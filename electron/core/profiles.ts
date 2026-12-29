import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ModProfile } from './types.ts';
import { getSkinsDirs, toggleSkin } from './wtScanner.ts';
import { listSoundPacks, toggleSoundPack } from './soundPacks.ts';
import { readConfigStatus, setCustomHangar, setSoundModEnabled } from './configBlk.ts';

export function listProfiles(storePath: string): ModProfile[] {
  try {
    if (fs.existsSync(storePath)) {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      return Array.isArray(parsed) ? (parsed as ModProfile[]) : [];
    }
  } catch {
    // ignore corrupt profiles
  }
  return [];
}

function saveProfiles(storePath: string, profiles: ModProfile[]): void {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, JSON.stringify(profiles, null, 2), 'utf8');
}

function listSkinFolderNames(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name);
}

export function saveCurrentAsProfile(
  name: string,
  description: string,
  wtPath: string,
  soundPacksStorePath: string,
  profilesStorePath: string,
): ModProfile[] {
  const { enabledDir } = getSkinsDirs(wtPath);
  const enabledSkins = listSkinFolderNames(enabledDir);
  const enabledSoundPacks = listSoundPacks(wtPath, soundPacksStorePath)
    .filter((p) => p.enabled)
    .map((p) => p.id);
  const cfg = readConfigStatus(wtPath);

  const profile: ModProfile = {
    id: crypto.randomUUID(),
    name: name.trim() || 'Мой профиль',
    description: description.trim(),
    createdAt: new Date().toISOString(),
    enabledSkins,
    enabledSoundPacks,
    soundModEnabled: cfg.soundModEnabled,
    hangarBlk: cfg.hangarBlk,
  };

  const profiles = listProfiles(profilesStorePath);
  profiles.unshift(profile);
  saveProfiles(profilesStorePath, profiles);
  return profiles;
}

export function applyProfile(
  profile: ModProfile,
  wtPath: string,
  soundPacksStorePath: string,
): void {
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const desiredSkins = new Set(profile.enabledSkins);

  // Move currently enabled skins NOT in desiredSkins -> disabled
  for (const name of listSkinFolderNames(enabledDir)) {
    if (!desiredSkins.has(name)) {
      try {
        toggleSkin(wtPath, name, false);
      } catch {
        // ignore missing/conflict
      }
    }
  }

  // Move disabled skins that ARE in desiredSkins -> enabled
  for (const name of listSkinFolderNames(disabledDir)) {
    if (desiredSkins.has(name)) {
      try {
        toggleSkin(wtPath, name, true);
      } catch {
        // ignore missing/conflict
      }
    }
  }

  // Sync sound packs
  const desiredPacks = new Set(profile.enabledSoundPacks);
  const packs = listSoundPacks(wtPath, soundPacksStorePath);
  for (const pack of packs) {
    const shouldEnable = desiredPacks.has(pack.id);
    if (pack.enabled !== shouldEnable) {
      toggleSoundPack(pack.id, shouldEnable, wtPath, soundPacksStorePath);
    }
  }

  // Sync config.blk safely (with auto-backup)
  const cfg = readConfigStatus(wtPath);
  if (cfg.exists) {
    setSoundModEnabled(wtPath, profile.soundModEnabled);
    setCustomHangar(wtPath, profile.hangarBlk);
  }
}

export function applyVanillaClean(wtPath: string, soundPacksStorePath: string): void {
  applyProfile(
    {
      id: 'vanilla',
      name: 'Чистая игра',
      description: '',
      createdAt: '',
      enabledSkins: [],
      enabledSoundPacks: [],
      soundModEnabled: false,
      hangarBlk: null,
    },
    wtPath,
    soundPacksStorePath,
  );
}

export function deleteProfile(id: string, profilesStorePath: string): ModProfile[] {
  const next = listProfiles(profilesStorePath).filter((p) => p.id !== id);
  saveProfiles(profilesStorePath, next);
  return next;
}
