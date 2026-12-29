import fs from 'node:fs';
import path from 'node:path';
import type { BlkTexturePair, ModType, ParsedSkinBlk } from './types.ts';

export function parseSkinBlk(filePath: string, content: string): ParsedSkinBlk | null {
  if (!/replace_tex\s*\{/i.test(content)) {
    return null;
  }

  const textures: BlkTexturePair[] = [];
  const blockRegex = /replace_tex\s*\{([\s\S]*?)\}/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(content)) !== null) {
    const body = match[1];
    const fromMatch = body.match(/from\s*:\s*t\s*=\s*"([^"]+)"/i);
    const toMatch = body.match(/to\s*:\s*t\s*=\s*"([^"]+)"/i);
    if (fromMatch && toMatch) {
      textures.push({ from: fromMatch[1], to: toMatch[1] });
    }
  }

  if (textures.length === 0) {
    return null;
  }

  const fileName = path.basename(filePath);
  const vehicleId = fileName.replace(/\.blk$/i, '');

  return { fileName, vehicleId, textures };
}

export function cloneSkinBlk(
  sourceContent: string,
  sourceVehicleId: string,
  targetVehicleId: string,
): string {
  const escapedSource = sourceVehicleId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fromPrefixRegex = new RegExp(
    `(from\\s*:\\s*t\\s*=\\s*")${escapedSource}([_*][^"]*")`,
    'gi',
  );
  return sourceContent.replace(fromPrefixRegex, `$1${targetVehicleId}$2`);
}

export function detectBlkKind(content: string): ModType {
  if (/replace_tex\s*\{/i.test(content)) return 'skin';
  if (/mission_settings\s*\{/i.test(content)) return 'mission';
  if (/(crosshair_distances|drawLines|crosshairColor|ballistic_calc|sightSize)/i.test(content)) {
    return 'sight';
  }
  if (/level\s*:\s*t\s*=\s*"levels\/hangar/i.test(content) || (/cameraPos/i.test(content) && /hangar/i.test(content))) {
    return 'hangar';
  }
  return 'unknown';
}

export interface DetectedModPackage {
  modType: ModType;
  skinDirs: string[];
  bankFiles: string[];
  sightDirs: string[];
  missionFiles: string[];
  hangarFiles: string[];
  vehicleIds: string[];
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

export function detectModTypeFromTree(rootDir: string): DetectedModPackage {
  const allFiles = walkFiles(rootDir);
  const skinDirSet = new Set<string>();
  const sightDirSet = new Set<string>();
  const vehicleIdSet = new Set<string>();
  const bankFiles: string[] = [];
  const missionFiles: string[] = [];
  const hangarFiles: string[] = [];

  for (const file of allFiles) {
    const lower = file.toLowerCase();
    if (lower.endsWith('.bank')) {
      bankFiles.push(file);
      continue;
    }
    if (!lower.endsWith('.blk')) continue;

    let content = '';
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }

    const kind = detectBlkKind(content);
    if (kind === 'skin') {
      const parsed = parseSkinBlk(file, content);
      if (parsed) {
        skinDirSet.add(path.dirname(file));
        vehicleIdSet.add(parsed.vehicleId);
      }
    } else if (kind === 'sight') {
      sightDirSet.add(path.dirname(file));
    } else if (kind === 'mission') {
      missionFiles.push(file);
    } else if (kind === 'hangar') {
      hangarFiles.push(file);
    }
  }

  let modType: ModType = 'unknown';
  if (skinDirSet.size > 0) {
    modType = 'skin';
  } else if (bankFiles.length > 0) {
    modType = 'sound';
  } else if (sightDirSet.size > 0) {
    modType = 'sight';
  } else if (hangarFiles.length > 0) {
    modType = 'hangar';
  } else if (missionFiles.length > 0) {
    modType = 'mission';
  }

  return {
    modType,
    skinDirs: Array.from(skinDirSet),
    bankFiles,
    sightDirs: Array.from(sightDirSet),
    missionFiles,
    hangarFiles,
    vehicleIds: Array.from(vehicleIdSet),
  };
}
