import fs from 'node:fs';
import path from 'node:path';
import { parseSkinBlk } from './blkParser.ts';
import { getSkinsDirs } from './wtScanner.ts';
import { isInsideDir } from './pathSafety.ts';
import type { CleanUnusedResult, UnusedSkinFile } from './types.ts';

function scanRoot(rootDir: string, enabled: boolean, out: UnusedSkinFile[]): void {
  if (!fs.existsSync(rootDir)) return;

  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;

    const folderPath = path.join(rootDir, entry.name);
    let children: fs.Dirent[];
    try {
      children = fs.readdirSync(folderPath, { withFileTypes: true });
    } catch {
      continue;
    }

    const blkFiles = children.filter((c) => c.isFile() && c.name.toLowerCase().endsWith('.blk'));
    if (blkFiles.length === 0) continue;

    const referenced = new Set<string>();
    let validBlkCount = 0;

    for (const blk of blkFiles) {
      const blkPath = path.join(folderPath, blk.name);
      try {
        const content = fs.readFileSync(blkPath, 'utf8');
        const parsed = parseSkinBlk(blkPath, content);
        if (!parsed) continue;
        validBlkCount++;
        for (const pair of parsed.textures) {
          referenced.add(path.basename(pair.to).toLowerCase());
        }
      } catch {
        // ignore unreadable blk
      }
    }

    // Safety: skip folders with no valid replace_tex .blk
    if (validBlkCount === 0) continue;

    for (const child of children) {
      if (!child.isFile()) continue;
      const lower = child.name.toLowerCase();
      if (!lower.endsWith('.dds') && !lower.endsWith('.tga')) continue;
      if (referenced.has(lower)) continue;

      const fullPath = path.join(folderPath, child.name);
      try {
        const sizeBytes = fs.statSync(fullPath).size;
        out.push({
          folderName: entry.name,
          enabled,
          fileName: child.name,
          fullPath,
          sizeBytes,
        });
      } catch {
        // ignore unreadable file
      }
    }
  }
}

export function scanUnusedSkinFiles(wtPath: string): UnusedSkinFile[] {
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const out: UnusedSkinFile[] = [];
  scanRoot(enabledDir, true, out);
  scanRoot(disabledDir, false, out);
  return out.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

export function cleanUnusedSkinFiles(wtPath: string, targetPaths: string[]): CleanUnusedResult {
  const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
  const allowedRoots = [path.resolve(enabledDir), path.resolve(disabledDir)];

  let removedCount = 0;
  let freedBytes = 0;

  for (const p of targetPaths) {
    const resolved = path.resolve(p);
    const lower = resolved.toLowerCase();
    if (!lower.endsWith('.dds') && !lower.endsWith('.tga')) continue;
    if (!allowedRoots.some((root) => isInsideDir(root, resolved))) continue;
    if (!fs.existsSync(resolved)) continue;

    try {
      const size = fs.statSync(resolved).size;
      fs.unlinkSync(resolved);
      removedCount++;
      freedBytes += size;
    } catch {
      // ignore locked/unreadable file
    }
  }

  return { removedCount, freedBytes };
}
