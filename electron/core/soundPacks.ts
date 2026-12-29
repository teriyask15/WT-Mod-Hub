import fs from 'node:fs';
import path from 'node:path';
import type { SoundPackConflict, SoundPackEntry } from './types.ts';
import {
  assertInsideDir,
  assertSafeNameSegment,
  atomicWriteFileSync,
  isInsideDir,
  WINDOWS_RESERVED_NAME_RE,
} from './pathSafety.ts';

interface StoredSoundPack {
  id: string;
  name: string;
  enabled: boolean;
  bankFiles: string[];
  installedAt: string;
}

interface SoundPacksStore {
  packs: StoredSoundPack[];
  managedFiles: string[];
}

function getPacksRoot(wtPath: string): string {
  return path.join(wtPath, '_wtmodhub_sound_packs');
}

function sanitizeId(name: string): string {
  const cleaned =
    name
      .toLowerCase()
      .replace(/[^a-zа-яё0-9_-]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'sound_pack';
  return WINDOWS_RESERVED_NAME_RE.test(cleaned) ? `_${cleaned}` : cleaned;
}

function loadStore(storePath: string): SoundPacksStore {
  try {
    if (fs.existsSync(storePath)) {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<SoundPacksStore>;
      return {
        packs: Array.isArray(parsed.packs) ? parsed.packs : [],
        managedFiles: Array.isArray(parsed.managedFiles) ? parsed.managedFiles : [],
      };
    }
  } catch {
    // ignore corrupt store
  }
  return { packs: [], managedFiles: [] };
}

function saveStore(storePath: string, store: SoundPacksStore): void {
  atomicWriteFileSync(storePath, JSON.stringify(store, null, 2), 'utf8');
}

function getPackDirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isFile()) continue;
    try {
      total += fs.statSync(path.join(dir, e.name)).size;
    } catch {
      // ignore
    }
  }
  return total;
}

export function syncSoundModDir(wtPath: string, storePath: string): void {
  const store = loadStore(storePath);
  const soundModDir = path.join(wtPath, 'sound', 'mod');
  fs.mkdirSync(soundModDir, { recursive: true });
  const packsRoot = getPacksRoot(wtPath);

  const desiredFiles = new Set<string>();
  const fileToSource = new Map<string, string>();

  for (const pack of store.packs) {
    if (!pack.enabled) continue;
    const packDir = path.join(packsRoot, pack.id);
    if (!isInsideDir(packsRoot, packDir)) continue;
    if (!fs.existsSync(packDir)) continue;
    for (const bf of pack.bankFiles) {
      const safeName = path.basename(bf);
      const src = path.join(packDir, safeName);
      if (!isInsideDir(packDir, src)) continue;
      if (fs.existsSync(src)) {
        desiredFiles.add(safeName);
        fileToSource.set(safeName, src);
      }
    }
  }

  // Remove previously managed files no longer active
  for (const oldFile of store.managedFiles) {
    const safeOld = path.basename(oldFile);
    if (!desiredFiles.has(safeOld)) {
      const p = path.join(soundModDir, safeOld);
      if (!isInsideDir(soundModDir, p)) continue;
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
    }
  }

  // Copy active pack files into sound/mod
  for (const [fileName, srcPath] of fileToSource.entries()) {
    const dest = path.join(soundModDir, path.basename(fileName));
    if (!isInsideDir(soundModDir, dest)) continue;
    fs.copyFileSync(srcPath, dest);
  }

  store.managedFiles = Array.from(desiredFiles);
  saveStore(storePath, store);
}

export function listSoundPacks(wtPath: string, storePath: string): SoundPackEntry[] {
  const store = loadStore(storePath);
  const packsRoot = getPacksRoot(wtPath);

  const entries: SoundPackEntry[] = store.packs.map((pack) => {
    const conflictsWith: SoundPackConflict[] = [];
    for (const other of store.packs) {
      if (other.id === pack.id) continue;
      if (!pack.enabled || !other.enabled) continue;
      const otherSet = new Set(other.bankFiles.map((f) => f.toLowerCase()));
      const overlap = pack.bankFiles.filter((f) => otherSet.has(f.toLowerCase()));
      if (overlap.length > 0) {
        conflictsWith.push({
          packId: other.id,
          packName: other.name,
          files: overlap,
        });
      }
    }

    return {
      id: pack.id,
      name: pack.name,
      enabled: pack.enabled,
      bankFiles: pack.bankFiles,
      sizeBytes: getPackDirSize(path.join(packsRoot, pack.id)),
      installedAt: pack.installedAt,
      conflictsWith,
    };
  });

  return entries;
}

export function installSoundPackFromFiles(
  packName: string,
  bankFilePaths: string[],
  wtPath: string,
  storePath: string,
): SoundPackEntry {
  const store = loadStore(storePath);
  const packsRoot = getPacksRoot(wtPath);
  fs.mkdirSync(packsRoot, { recursive: true });

  const baseId = sanitizeId(packName);
  let id = baseId;
  let counter = 2;
  while (store.packs.some((p) => p.id === id) || fs.existsSync(path.join(packsRoot, id))) {
    id = `${baseId}_${counter++}`;
  }

  const packDir = path.join(packsRoot, id);
  fs.mkdirSync(packDir, { recursive: true });

  const bankFiles: string[] = [];
  for (const src of bankFilePaths) {
    const fileName = path.basename(src);
    fs.copyFileSync(src, path.join(packDir, fileName));
    bankFiles.push(fileName);
  }

  const stored: StoredSoundPack = {
    id,
    name: packName.trim() || id,
    enabled: true,
    bankFiles: Array.from(new Set(bankFiles)),
    installedAt: new Date().toISOString(),
  };

  store.packs.push(stored);
  saveStore(storePath, store);
  syncSoundModDir(wtPath, storePath);

  const list = listSoundPacks(wtPath, storePath);
  return list.find((p) => p.id === id)!;
}

export function toggleSoundPack(
  packId: string,
  enabled: boolean,
  wtPath: string,
  storePath: string,
): SoundPackEntry[] {
  const store = loadStore(storePath);
  const target = store.packs.find((p) => p.id === packId);
  if (!target) {
    throw new Error(`Пак озвучки не найден: ${packId}`);
  }
  target.enabled = enabled;
  saveStore(storePath, store);
  syncSoundModDir(wtPath, storePath);
  return listSoundPacks(wtPath, storePath);
}

export function deleteSoundPack(
  packId: string,
  wtPath: string,
  storePath: string,
): SoundPackEntry[] {
  const safeId = assertSafeNameSegment(packId, 'ID пака озвучки');
  const packsRoot = getPacksRoot(wtPath);
  const packDir = assertInsideDir(packsRoot, path.join(packsRoot, safeId), 'Папка пака озвучки');

  const store = loadStore(storePath);
  store.packs = store.packs.filter((p) => p.id !== safeId);
  saveStore(storePath, store);

  if (fs.existsSync(packDir)) {
    fs.rmSync(packDir, { recursive: true, force: true });
  }
  syncSoundModDir(wtPath, storePath);
  return listSoundPacks(wtPath, storePath);
}

export function getManagedSoundFileNames(storePath: string): Set<string> {
  const store = loadStore(storePath);
  return new Set(store.managedFiles.map((f) => f.toLowerCase()));
}
