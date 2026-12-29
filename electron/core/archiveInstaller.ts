import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { detectModTypeFromTree } from './blkParser.ts';
import { installSoundPackFromFiles } from './soundPacks.ts';
import { setSoundModEnabled } from './configBlk.ts';
import { assertInsideDir, sanitizeWindowsName } from './pathSafety.ts';
import type { InstallResult, MetadataStore } from './types.ts';

const execFileAsync = promisify(execFile);

export function find7zExecutable(): string | null {
  const candidates = [
    'C:\\WINDOWS\\system32\\7z.exe',
    'C:\\Program Files\\7-Zip\\7z.exe',
    'C:\\Program Files (x86)\\7-Zip\\7z.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function sanitizeFolderName(name: string): string {
  return sanitizeWindowsName(name, 'WT_Skin');
}

const DANGEROUS_HANGAR_EXTS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.msi',
  '.scr',
  '.com',
  '.sys',
  '.lnk',
  '.reg',
  '.hta',
]);

export function isDangerousHangarFile(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.?\//, '');
  const lower = normalized.toLowerCase();
  if (lower === 'config.blk' || lower === 'config.blk.wtmodhub.bak') {
    return true;
  }
  const ext = path.extname(lower);
  return DANGEROUS_HANGAR_EXTS.has(ext);
}

function getUniqueDirPath(parentDir: string, desiredName: string): string {
  const base = sanitizeFolderName(desiredName);
  let candidate = path.join(parentDir, base);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(parentDir, `${base} (${counter})`);
    counter++;
  }
  return candidate;
}

interface CopyOptions {
  blockDangerousFiles?: boolean;
  rootDest?: string;
  currentRel?: string;
}

function copyDirRecursive(src: string, dest: string, options: CopyOptions = {}) {
  const rootDest = options.rootDest || dest;
  const currentRel = options.currentRel || '';
  fs.mkdirSync(dest, { recursive: true });

  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;

    const srcPath = path.join(src, entry.name);
    const relPath = currentRel ? `${currentRel}/${entry.name}` : entry.name;
    const destPath = assertInsideDir(
      rootDest,
      path.join(dest, entry.name),
      'Путь распаковки',
    );

    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath, {
        blockDangerousFiles: options.blockDangerousFiles,
        rootDest,
        currentRel: relPath,
      });
    } else if (entry.isFile()) {
      if (options.blockDangerousFiles && isDangerousHangarFile(relPath)) {
        continue;
      }
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export async function extractArchive(archivePath: string, destDir: string): Promise<void> {
  fs.mkdirSync(destDir, { recursive: true });
  const sevenZip = find7zExecutable();

  if (sevenZip) {
    try {
      await execFileAsync(sevenZip, ['x', archivePath, `-o${destDir}`, '-y', '-p'], {
        windowsHide: true,
        timeout: 120_000,
        maxBuffer: 1024 * 1024 * 10,
      });
      return;
    } catch (err) {
      const e = err as { killed?: boolean; stderr?: string; message?: string };
      if (e.killed) {
        throw new Error('Таймаут распаковки архива (возможно, архив повреждён или слишком большой).');
      }
      const stderr = String(e.stderr || e.message || '');
      if (/wrong password|can not open encrypted archive/i.test(stderr)) {
        throw new Error('Архив защищён паролем. Распакуй его вручную.');
      }
      throw err;
    }
  }

  if (archivePath.toLowerCase().endsWith('.zip')) {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
      ],
      { windowsHide: true, timeout: 120_000 },
    );
    return;
  }

  throw new Error('Для распаковки .rar / .7z нужен установленный 7-Zip.');
}

export function isGenericSiteTitle(title?: string): boolean {
  if (!title) return true;
  const trimmed = title.trim();
  if (!trimmed) return true;
  return /^(wt live|war thunder live)\s*([/|\-—]|$)/i.test(trimmed) ||
    /^(camouflages|sights|sounds|locations|missions|download|скачать|file|archive|attachment)$/i.test(trimmed);
}

export interface InstallOptions {
  title?: string;
  sourceUrl?: string;
  thumbnailPath?: string;
  metadataStore?: MetadataStore;
  soundPacksStorePath?: string;
}

export async function installArchiveToWt(
  archivePath: string,
  wtPath: string,
  options: InstallOptions = {},
): Promise<InstallResult> {
  const usableTitle = !isGenericSiteTitle(options.title) ? options.title?.trim() : undefined;
  if (!fs.existsSync(archivePath)) {
    return {
      ok: false,
      modType: 'unknown',
      installedNames: [],
      targetDir: '',
      vehicleIds: [],
      message: 'Файл архива не найден.',
      error: `Not found: ${archivePath}`,
    };
  }

  const lowerArchive = archivePath.toLowerCase();
  const baseArchiveName = path.basename(archivePath, path.extname(archivePath));

  // Direct single-file drop support (.bank)
  if (lowerArchive.endsWith('.bank')) {
    if (options.soundPacksStorePath) {
      const packName = usableTitle || baseArchiveName;
      const pack = installSoundPackFromFiles(packName, [archivePath], wtPath, options.soundPacksStorePath);
      try { setSoundModEnabled(wtPath, true); } catch { /* ignore if no config.blk */ }
      return {
        ok: true,
        modType: 'sound',
        installedNames: [pack.name],
        targetDir: path.join(wtPath, 'sound', 'mod'),
        vehicleIds: [],
        message: `Пак озвучки «${pack.name}» установлен и включён!`,
      };
    }
    const soundModDir = path.join(wtPath, 'sound', 'mod');
    fs.mkdirSync(soundModDir, { recursive: true });
    const destFile = path.join(soundModDir, path.basename(archivePath));
    fs.copyFileSync(archivePath, destFile);
    return {
      ok: true,
      modType: 'sound',
      installedNames: [path.basename(archivePath)],
      targetDir: soundModDir,
      vehicleIds: [],
      message: `Звуковой файл установлен в sound/mod (${path.basename(archivePath)}). Не забудь включить озвучки во вкладке «Моды и Конфиг».`,
    };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-'));
  try {
    await extractArchive(archivePath, tempDir);
    const detected = detectModTypeFromTree(tempDir);

    if (detected.modType === 'skin') {
      const userSkinsDir = path.join(wtPath, 'UserSkins');
      fs.mkdirSync(userSkinsDir, { recursive: true });
      const installedNames: string[] = [];

      for (let i = 0; i < detected.skinDirs.length; i++) {
        const skinSrc = detected.skinDirs[i];
        const rawDirName = path.basename(skinSrc);
        const preferredName =
          detected.skinDirs.length === 1 && usableTitle
            ? sanitizeFolderName(usableTitle).slice(0, 72)
            : rawDirName === path.basename(tempDir)
              ? baseArchiveName
              : rawDirName;

        const destDir = getUniqueDirPath(userSkinsDir, preferredName);
        assertInsideDir(userSkinsDir, destDir, 'Папка скина');
        copyDirRecursive(skinSrc, destDir, { rootDest: userSkinsDir });
        const folderName = path.basename(destDir);
        installedNames.push(folderName);

        if (options.metadataStore) {
          options.metadataStore[folderName] = {
            title: usableTitle || folderName,
            sourceUrl: options.sourceUrl,
            thumbnailPath: options.thumbnailPath,
            installedAt: new Date().toISOString(),
          };
        }
      }

      const vehiclesText = detected.vehicleIds.length > 0 ? detected.vehicleIds.slice(0, 3).join(', ') : '';
      return {
        ok: true,
        modType: 'skin',
        installedNames,
        targetDir: userSkinsDir,
        vehicleIds: detected.vehicleIds,
        message: vehiclesText
          ? `Скин установлен для ${vehiclesText}! Обнови камуфляж в ангаре.`
          : `Скин установлен (${installedNames.join(', ')})! Обнови камуфляж в ангаре.`,
      };
    }

    if (detected.modType === 'sound') {
      if (options.soundPacksStorePath) {
        const packName = usableTitle || baseArchiveName;
        const pack = installSoundPackFromFiles(
          packName,
          detected.bankFiles,
          wtPath,
          options.soundPacksStorePath,
        );
        try { setSoundModEnabled(wtPath, true); } catch { /* ignore if no config.blk */ }
        return {
          ok: true,
          modType: 'sound',
          installedNames: [pack.name],
          targetDir: path.join(wtPath, 'sound', 'mod'),
          vehicleIds: [],
          message: `Пак озвучки «${pack.name}» установлен (${pack.bankFiles.length} файл.) и включён!`,
        };
      }
      const soundModDir = path.join(wtPath, 'sound', 'mod');
      fs.mkdirSync(soundModDir, { recursive: true });
      const installedNames: string[] = [];
      for (const bankFile of detected.bankFiles) {
        const fileName = path.basename(bankFile);
        fs.copyFileSync(bankFile, path.join(soundModDir, fileName));
        installedNames.push(fileName);
      }
      return {
        ok: true,
        modType: 'sound',
        installedNames,
        targetDir: soundModDir,
        vehicleIds: [],
        message: `Озвучка установлена (${installedNames.length} файл.). Включи «Озвучки» во вкладке «Моды и Конфиг».`,
      };
    }

    if (detected.modType === 'sight') {
      const sightsDir = path.join(wtPath, 'UserSights');
      fs.mkdirSync(sightsDir, { recursive: true });
      const installedNames: string[] = [];
      for (const sightSrc of detected.sightDirs) {
        const folderName =
          path.resolve(sightSrc) === path.resolve(tempDir)
            ? sanitizeFolderName(options.title || baseArchiveName)
            : sanitizeFolderName(path.basename(sightSrc));
        const destDir = assertInsideDir(
          sightsDir,
          path.join(sightsDir, folderName),
          'Папка прицела',
        );
        copyDirRecursive(sightSrc, destDir, { rootDest: sightsDir });
        installedNames.push(folderName);
      }
      return {
        ok: true,
        modType: 'sight',
        installedNames,
        targetDir: sightsDir,
        vehicleIds: [],
        message: `Прицел установлен в UserSights (${installedNames.join(', ')}).`,
      };
    }

    if (detected.modType === 'mission') {
      const missionsDir = path.join(wtPath, 'UserMissions');
      fs.mkdirSync(missionsDir, { recursive: true });
      const installedNames: string[] = [];
      for (const missionFile of detected.missionFiles) {
        const fileName = path.basename(missionFile);
        const destFile = assertInsideDir(
          missionsDir,
          path.join(missionsDir, fileName),
          'Файл миссии',
        );
        fs.copyFileSync(missionFile, destFile);
        installedNames.push(fileName);
      }
      return {
        ok: true,
        modType: 'mission',
        installedNames,
        targetDir: missionsDir,
        vehicleIds: [],
        message: `Миссия установлена в UserMissions (${installedNames.join(', ')}).`,
      };
    }

    if (detected.modType === 'hangar') {
      copyDirRecursive(tempDir, wtPath, { blockDangerousFiles: true, rootDest: wtPath });
      const names = detected.hangarFiles.map((f) => path.relative(tempDir, f));
      return {
        ok: true,
        modType: 'hangar',
        installedNames: names,
        targetDir: wtPath,
        vehicleIds: [],
        message: `Ангар скопирован (${names.join(', ')}). Выбери его во вкладке «Моды и Конфиг».`,
      };
    }

    return {
      ok: false,
      modType: 'unknown',
      installedNames: [],
      targetDir: '',
      vehicleIds: [],
      message: 'Не удалось автоматически определить тип мода в архиве.',
      error: 'No recognized .blk (skin/sight/hangar/mission) or .bank files found.',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      modType: 'unknown',
      installedNames: [],
      targetDir: '',
      vehicleIds: [],
      message: `Ошибка установки архива: ${message}`,
      error: message,
    };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}
