import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cloneSkinBlk, detectBlkKind, parseSkinBlk } from './blkParser.ts';
import { find7zExecutable, sanitizeFolderName } from './archiveInstaller.ts';
import { generateTextureThumbnail } from './textureThumb.ts';
import {
  assertInsideDir,
  assertSafeNameSegment,
  sanitizeWindowsName,
} from './pathSafety.ts';
import type {
  MetadataStore,
  ModInventory,
  OtherModFile,
  SkinEntry,
  WtValidation,
} from './types.ts';

export function detectWarThunderPath(): string {
  const candidates = [
    'D:\\SteamLibrary\\steamapps\\common\\War Thunder',
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\War Thunder',
    'C:\\SteamLibrary\\steamapps\\common\\War Thunder',
    'E:\\SteamLibrary\\steamapps\\common\\War Thunder',
    'F:\\SteamLibrary\\steamapps\\common\\War Thunder',
    'C:\\War Thunder',
    'D:\\War Thunder',
  ];

  for (const p of candidates) {
    if (fs.existsSync(p) && fs.existsSync(path.join(p, 'config.blk'))) {
      return p;
    }
  }
  return '';
}

export function validateWtPath(wtPath: string): WtValidation {
  const exists = Boolean(wtPath && fs.existsSync(wtPath));
  return {
    wtPath,
    exists,
    hasUserSkins: exists && fs.existsSync(path.join(wtPath, 'UserSkins')),
    hasUserSights: exists && fs.existsSync(path.join(wtPath, 'UserSights')),
    hasUserMissions: exists && fs.existsSync(path.join(wtPath, 'UserMissions')),
    hasSoundMod: exists && fs.existsSync(path.join(wtPath, 'sound', 'mod')),
    hasConfigBlk: exists && fs.existsSync(path.join(wtPath, 'config.blk')),
    sevenZipPath: find7zExecutable(),
  };
}

function getDirSize(dir: string): number {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += getDirSize(full);
    } else if (entry.isFile()) {
      try {
        total += fs.statSync(full).size;
      } catch {
        // ignore unreadable
      }
    }
  }
  return total;
}

function imageFileToDataUrl(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (stat.size > 6 * 1024 * 1024) return null; // skip huge files
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
            ? 'image/gif'
            : 'image/jpeg';
    const data = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${data}`;
  } catch {
    return null;
  }
}

export function getSkinsDirs(wtPath: string) {
  return {
    enabledDir: path.join(wtPath, 'UserSkins'),
    disabledDir: path.join(wtPath, '_wtmodhub_disabled', 'UserSkins'),
  };
}

function isNormalOrDamageName(name: string): boolean {
  return /(_n\d*|_dmg|_ao|_rough|_metal|_bump|_normal|_spec)\.(dds|tga)$/i.test(name);
}

export function pickPrimaryColorTexture(folderPath: string, blkFiles: string[]): string | null {
  const blkCandidates = new Set<string>();

  for (const blkName of blkFiles) {
    const blkPath = path.join(folderPath, blkName);
    try {
      const content = fs.readFileSync(blkPath, 'utf8');
      const parsed = parseSkinBlk(blkPath, content);
      if (!parsed) continue;
      for (const pair of parsed.textures) {
        if (/_n\*|_dmg/i.test(pair.from)) continue;
        if (!/(^|_)c(\*|$)|(^|_)a(\*|$)/i.test(pair.from)) continue;
        if (pair.to.toLowerCase().endsWith('.dds') || pair.to.toLowerCase().endsWith('.tga')) {
          const full = path.join(folderPath, pair.to);
          if (fs.existsSync(full) && !isNormalOrDamageName(pair.to)) {
            blkCandidates.add(full);
          }
        }
      }
    } catch {
      // ignore unreadable blk
    }
  }

  const pickLargest = (paths: string[]): string | null => {
    let best: string | null = null;
    let bestSize = -1;
    for (const p of paths) {
      try {
        const size = fs.statSync(p).size;
        if (size > bestSize) {
          bestSize = size;
          best = p;
        }
      } catch {
        // ignore
      }
    }
    return best;
  };

  if (blkCandidates.size > 0) {
    const picked = pickLargest(Array.from(blkCandidates));
    if (picked) return picked;
  }

  // Fallback: scan directory for largest non-normal/non-damage texture
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(folderPath, { withFileTypes: true });
  } catch {
    return null;
  }

  const colorFiles: string[] = [];
  const allTexFiles: string[] = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const lower = e.name.toLowerCase();
    if (!lower.endsWith('.dds') && !lower.endsWith('.tga')) continue;
    const full = path.join(folderPath, e.name);
    allTexFiles.push(full);
    if (!isNormalOrDamageName(e.name)) {
      colorFiles.push(full);
    }
  }

  return pickLargest(colorFiles) || pickLargest(allTexFiles);
}

function scanSkinRoot(
  rootDir: string,
  enabled: boolean,
  metadataStore: MetadataStore,
  thumbsCacheDir?: string,
): SkinEntry[] {
  if (!fs.existsSync(rootDir)) return [];
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  const results: SkinEntry[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.')) continue;

    const folderPath = path.join(rootDir, entry.name);
    let children: fs.Dirent[] = [];
    try {
      children = fs.readdirSync(folderPath, { withFileTypes: true });
    } catch {
      continue;
    }

    const blkFiles: string[] = [];
    const vehicleIds: string[] = [];
    const textureFiles: string[] = [];
    let hasHeavyTga = false;
    let inlinePreviewPath: string | null = null;

    for (const child of children) {
      if (!child.isFile()) continue;
      const lower = child.name.toLowerCase();
      const childPath = path.join(folderPath, child.name);

      if (lower.endsWith('.blk')) {
        blkFiles.push(child.name);
        try {
          const content = fs.readFileSync(childPath, 'utf8');
          const parsed = parseSkinBlk(childPath, content);
          if (parsed) vehicleIds.push(parsed.vehicleId);
        } catch {
          // ignore unreadable blk
        }
      } else if (lower.endsWith('.dds') || lower.endsWith('.tga')) {
        textureFiles.push(child.name);
        if (lower.endsWith('.tga')) {
          hasHeavyTga = true;
        }
      } else if (
        !inlinePreviewPath &&
        (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png') || lower.endsWith('.webp'))
      ) {
        inlinePreviewPath = childPath;
      }
    }

    const meta = metadataStore[entry.name] || {};
    let thumbPath: string | null =
      meta.thumbnailPath && fs.existsSync(meta.thumbnailPath)
        ? meta.thumbnailPath
        : inlinePreviewPath;

    if (!thumbPath && thumbsCacheDir && textureFiles.length > 0) {
      const primaryTex = pickPrimaryColorTexture(folderPath, blkFiles);
      if (primaryTex) {
        thumbPath = generateTextureThumbnail(primaryTex, thumbsCacheDir);
      }
    }

    const uniqueVehicles =
      vehicleIds.length > 0
        ? Array.from(new Set(vehicleIds))
        : blkFiles.map((b) => b.replace(/\.blk$/i, ''));

    // Put the vehicle ID matching the folder name first (e.g. ef_2000_block_10, su_27)
    const folderLower = entry.name.toLowerCase();
    uniqueVehicles.sort((a, b) => {
      const aMatch = folderLower.includes(a.toLowerCase()) ? 0 : 1;
      const bMatch = folderLower.includes(b.toLowerCase()) ? 0 : 1;
      return aMatch - bMatch;
    });

    results.push({
      folderName: entry.name,
      displayName: meta.title || entry.name,
      folderPath,
      enabled,
      vehicleIds: uniqueVehicles,
      blkFiles,
      textureFiles,
      hasHeavyTga,
      sizeBytes: getDirSize(folderPath),
      thumbnailDataUrl: thumbPath ? imageFileToDataUrl(thumbPath) : null,
      sourceUrl: meta.sourceUrl || null,
      installedAt: meta.installedAt || null,
      tags: meta.tags || [],
    });
  }

  return results;
}

export function scanSkins(
  wtPath: string,
  metadataStore: MetadataStore,
  thumbsCacheDir?: string,
): SkinEntry[] {
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const all = [
    ...scanSkinRoot(enabledDir, true, metadataStore, thumbsCacheDir),
    ...scanSkinRoot(disabledDir, false, metadataStore, thumbsCacheDir),
  ];
  return all.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, 'ru');
  });
}

const ALLOWED_THUMB_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
const MAX_THUMB_BYTES = 20 * 1024 * 1024;

export function setSkinThumbnail(
  folderName: string,
  imagePath: string,
  metadataStore: MetadataStore,
  thumbsDir: string,
): string {
  assertSafeNameSegment(folderName, 'Имя папки скина');
  if (!fs.existsSync(imagePath)) {
    throw new Error(`Файл изображения не найден: ${imagePath}`);
  }
  const ext = path.extname(imagePath).toLowerCase();
  if (!ALLOWED_THUMB_EXTS.has(ext)) {
    throw new Error('Неподдерживаемый формат обложки. Используй .png, .jpg, .jpeg, .webp или .bmp.');
  }
  const stat = fs.statSync(imagePath);
  if (stat.size > MAX_THUMB_BYTES) {
    throw new Error('Файл обложки слишком большой (максимум 20 МБ).');
  }
  fs.mkdirSync(thumbsDir, { recursive: true });
  const destPath = path.join(thumbsDir, `custom_${crypto.randomUUID()}${ext}`);
  fs.copyFileSync(imagePath, destPath);
  const prev = metadataStore[folderName] || {};
  metadataStore[folderName] = { ...prev, thumbnailPath: destPath };
  return destPath;
}

export function toggleSkin(wtPath: string, folderName: string, enable: boolean): void {
  const safeFolder = assertSafeNameSegment(folderName, 'Имя папки скина');
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const fromRoot = enable ? disabledDir : enabledDir;
  const toRoot = enable ? enabledDir : disabledDir;
  const src = assertInsideDir(fromRoot, path.join(fromRoot, safeFolder), 'Путь скина');
  const dest = assertInsideDir(toRoot, path.join(toRoot, safeFolder), 'Целевой путь скина');

  if (!fs.existsSync(src)) {
    throw new Error(`Папка скина не найдена: ${src}`);
  }
  fs.mkdirSync(toRoot, { recursive: true });
  if (fs.existsSync(dest)) {
    throw new Error(`В целевой папке уже существует скин «${safeFolder}».`);
  }
  fs.renameSync(src, dest);
}

export function renameSkin(
  wtPath: string,
  oldName: string,
  newName: string,
  enabled: boolean,
  metadataStore: MetadataStore,
): string {
  const safeOldName = assertSafeNameSegment(oldName, 'Текущее имя скина');
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const root = enabled ? enabledDir : disabledDir;
  const safeNewName = sanitizeWindowsName(newName, '');
  if (!safeNewName) {
    throw new Error('Новое имя скина не может быть пустым.');
  }
  const src = assertInsideDir(root, path.join(root, safeOldName), 'Текущий путь скина');
  const dest = assertInsideDir(root, path.join(root, safeNewName), 'Новый путь скина');

  if (!fs.existsSync(src)) {
    throw new Error(`Папка скина не найдена: ${src}`);
  }
  if (safeOldName !== safeNewName) {
    if (fs.existsSync(dest)) {
      throw new Error(`Папка «${safeNewName}» уже существует.`);
    }
    fs.renameSync(src, dest);
  }

  const prevMeta = metadataStore[safeOldName] || {};
  delete metadataStore[safeOldName];
  metadataStore[safeNewName] = { ...prevMeta, title: newName.trim() || safeNewName };
  return safeNewName;
}

export function deleteSkin(
  wtPath: string,
  folderName: string,
  enabled: boolean,
  metadataStore: MetadataStore,
): void {
  const safeFolder = assertSafeNameSegment(folderName, 'Имя папки скина');
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const root = enabled ? enabledDir : disabledDir;
  const target = assertInsideDir(root, path.join(root, safeFolder), 'Путь скина');
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
  }
  delete metadataStore[safeFolder];
}

export function cloneSkinBlkForVehicle(
  wtPath: string,
  folderName: string,
  enabled: boolean,
  sourceBlkName: string,
  targetVehicleId: string,
): string {
  const safeFolder = assertSafeNameSegment(folderName, 'Имя папки скина');
  const safeSourceBlk = assertSafeNameSegment(sourceBlkName, 'Имя файла .blk');
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const root = enabled ? enabledDir : disabledDir;
  const folderPath = assertInsideDir(root, path.join(root, safeFolder), 'Папка скина');
  const srcBlkPath = assertInsideDir(
    folderPath,
    path.join(folderPath, safeSourceBlk),
    'Исходный файл .blk',
  );
  if (!fs.existsSync(srcBlkPath)) {
    throw new Error(`Исходный .blk не найден: ${safeSourceBlk}`);
  }

  const cleanTarget = targetVehicleId.trim().replace(/\.blk$/i, '');
  if (!cleanTarget || !/^[a-z0-9._-]+$/i.test(cleanTarget) || cleanTarget.includes('..')) {
    throw new Error('Укажи корректный ID техники (например, ef_2000_aesa).');
  }
  const safeTargetId = assertSafeNameSegment(
    sanitizeFolderName(cleanTarget).replace(/\.blk$/i, ''),
    'ID техники',
  );

  const sourceVehicleId = safeSourceBlk.replace(/\.blk$/i, '');
  const content = fs.readFileSync(srcBlkPath, 'utf8');
  const cloned = cloneSkinBlk(content, sourceVehicleId, safeTargetId);
  const destFileName = `${safeTargetId}.blk`;
  const destPath = assertInsideDir(
    folderPath,
    path.join(folderPath, destFileName),
    'Целевой файл .blk',
  );
  fs.writeFileSync(destPath, cloned, 'utf8');
  return destFileName;
}

function collectFilesRecursive(
  dir: string,
  baseDir: string,
  category: OtherModFile['category'],
  extFilter: string[],
  out: OtherModFile[] = [],
): OtherModFile[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, baseDir, category, extFilter, out);
    } else if (entry.isFile()) {
      const lower = entry.name.toLowerCase();
      if (extFilter.some((ext) => lower.endsWith(ext))) {
        const rel = path.relative(baseDir, full);
        const parentRel = path.dirname(rel);
        out.push({
          name: entry.name,
          relativePath: rel,
          fullPath: full,
          sizeBytes: fs.statSync(full).size,
          category,
          vehicleHint: parentRel !== '.' ? parentRel : undefined,
        });
      }
    }
  }
  return out;
}

export function scanOtherMods(wtPath: string): ModInventory {
  const soundsDir = path.join(wtPath, 'sound', 'mod');
  const sightsDir = path.join(wtPath, 'UserSights');
  const missionsDir = path.join(wtPath, 'UserMissions');

  const sounds = collectFilesRecursive(soundsDir, soundsDir, 'sound', ['.bank']);
  const sights = collectFilesRecursive(sightsDir, sightsDir, 'sight', ['.blk']);
  const missions = collectFilesRecursive(missionsDir, missionsDir, 'mission', ['.blk']);

  const hangars: OtherModFile[] = [];
  if (fs.existsSync(wtPath)) {
    for (const entry of fs.readdirSync(wtPath, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const lower = entry.name.toLowerCase();
      if (!lower.endsWith('.blk') || lower === 'config.blk' || lower.endsWith('.bak')) continue;
      if (lower.includes('hangar')) {
        const full = path.join(wtPath, entry.name);
        hangars.push({
          name: entry.name,
          relativePath: entry.name,
          fullPath: full,
          sizeBytes: fs.statSync(full).size,
          category: 'hangar',
        });
        continue;
      }
      try {
        const content = fs.readFileSync(fullPath(wtPath, entry.name), 'utf8');
        if (detectBlkKind(content) === 'hangar') {
          const full = path.join(wtPath, entry.name);
          hangars.push({
            name: entry.name,
            relativePath: entry.name,
            fullPath: full,
            sizeBytes: fs.statSync(full).size,
            category: 'hangar',
          });
        }
      } catch {
        // ignore unreadable
      }
    }
  }

  return { sounds, sights, missions, hangars };
}

function fullPath(root: string, name: string): string {
  return path.join(root, name);
}
