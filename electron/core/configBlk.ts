import fs from 'node:fs';
import path from 'node:path';
import type { ConfigStatus } from './types.ts';
import { atomicWriteFileSync } from './pathSafety.ts';

function getPaths(wtPath: string) {
  const configPath = path.join(wtPath, 'config.blk');
  const backupPath = path.join(wtPath, 'config.blk.wtmodhub.bak');
  return { configPath, backupPath };
}

function findNamedBlockRange(
  lines: string[],
  blockName: string,
): { start: number; end: number } | null {
  const regex = new RegExp(`^\\s*${blockName}\\s*\\{`);
  let start = -1;
  let depth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (start === -1) {
      if (regex.test(line)) {
        start = i;
        for (const ch of line) {
          if (ch === '{') depth++;
          else if (ch === '}') depth--;
        }
        if (depth === 0) return { start, end: i };
      }
    } else {
      for (const ch of line) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      if (depth === 0) return { start, end: i };
    }
  }

  return null;
}

function readBoolInBlock(lines: string[], blockName: string, keyName: string): boolean {
  const range = findNamedBlockRange(lines, blockName);
  if (!range) return false;
  const blockText = lines.slice(range.start, range.end + 1).join('\n');
  const rx = new RegExp(`${keyName}\\s*:\\s*b\\s*=\\s*(yes|no|true|false)`, 'i');
  const match = blockText.match(rx);
  if (!match) return false;
  const val = match[1].toLowerCase();
  return val === 'yes' || val === 'true';
}

function setBoolInBlock(
  wtPath: string,
  blockName: string,
  keyName: string,
  enabled: boolean,
): ConfigStatus {
  const { configPath } = getPaths(wtPath);
  ensureConfigBackup(wtPath);

  const raw = fs.readFileSync(configPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  const boolStr = enabled ? 'yes' : 'no';
  const keyRx = new RegExp(`${keyName}\\s*:\\s*b\\s*=`, 'i');
  const valRx = new RegExp(`${keyName}\\s*:\\s*b\\s*=\\s*(yes|no|true|false)`, 'i');

  const range = findNamedBlockRange(lines, blockName);
  if (range) {
    let updated = false;
    for (let i = range.start; i <= range.end; i++) {
      if (keyRx.test(lines[i])) {
        lines[i] = lines[i].replace(valRx, `${keyName}:b=${boolStr}`);
        updated = true;
        break;
      }
    }
    if (!updated) {
      lines.splice(range.end, 0, `  ${keyName}:b=${boolStr}`);
    }
  } else {
    if (lines.length > 0 && lines[lines.length - 1] !== '') {
      lines.push('');
    }
    lines.push(`${blockName}{`, `  ${keyName}:b=${boolStr}`, '}');
  }

  atomicWriteFileSync(configPath, lines.join(eol), 'utf8');
  return readConfigStatus(wtPath);
}

export function readConfigStatus(wtPath: string): ConfigStatus {
  const { configPath, backupPath } = getPaths(wtPath);
  const exists = fs.existsSync(configPath);
  const hasBackup = fs.existsSync(backupPath);

  if (!exists) {
    return {
      exists: false,
      soundModEnabled: false,
      testLocalization: false,
      hangarBlk: null,
      hasBackup,
      configPath,
      backupPath,
    };
  }

  const content = fs.readFileSync(configPath, 'utf8');
  const lines = content.split(/\r?\n/);

  const soundModEnabled = readBoolInBlock(lines, 'sound', 'enable_mod');
  const testLocalization = readBoolInBlock(lines, 'debug', 'testLocalization');

  let hangarBlk: string | null = null;
  let topDepth = 0;
  for (const line of lines) {
    if (topDepth === 0) {
      const hangarMatch = line.match(/^\s*hangarBlk\s*:\s*t\s*=\s*"([^"]+)"/i);
      if (hangarMatch) {
        hangarBlk = hangarMatch[1];
      }
    }
    for (const ch of line) {
      if (ch === '{') topDepth++;
      else if (ch === '}') topDepth = Math.max(0, topDepth - 1);
    }
  }

  return {
    exists: true,
    soundModEnabled,
    testLocalization,
    hangarBlk,
    hasBackup,
    configPath,
    backupPath,
  };
}

export function ensureConfigBackup(wtPath: string): string {
  const { configPath, backupPath } = getPaths(wtPath);
  if (!fs.existsSync(configPath)) {
    throw new Error(`Файл config.blk не найден: ${configPath}`);
  }
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(configPath, backupPath);
  }
  return backupPath;
}

export function createConfigBackupOverwrite(wtPath: string): string {
  const { configPath, backupPath } = getPaths(wtPath);
  if (!fs.existsSync(configPath)) {
    throw new Error(`Файл config.blk не найден: ${configPath}`);
  }
  fs.copyFileSync(configPath, backupPath);
  return backupPath;
}

export function restoreConfigBackup(wtPath: string): ConfigStatus {
  const { configPath, backupPath } = getPaths(wtPath);
  if (!fs.existsSync(backupPath)) {
    throw new Error('Резервная копия config.blk.wtmodhub.bak не найдена.');
  }
  fs.copyFileSync(backupPath, configPath);
  return readConfigStatus(wtPath);
}

export function setSoundModEnabled(wtPath: string, enabled: boolean): ConfigStatus {
  return setBoolInBlock(wtPath, 'sound', 'enable_mod', enabled);
}

export function setTestLocalization(wtPath: string, enabled: boolean): ConfigStatus {
  return setBoolInBlock(wtPath, 'debug', 'testLocalization', enabled);
}

export function setCustomHangar(wtPath: string, hangarBlkRelPath: string | null): ConfigStatus {
  if (hangarBlkRelPath !== null) {
    const normalized = hangarBlkRelPath.replace(/\\/g, '/');
    if (
      /[\r\n"\0]/.test(hangarBlkRelPath) ||
      normalized.split('/').some((seg) => seg === '..')
    ) {
      throw new Error('Недопустимый путь к файлу ангара.');
    }
  }

  const { configPath } = getPaths(wtPath);
  ensureConfigBackup(wtPath);

  const raw = fs.readFileSync(configPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);

  const filtered: string[] = [];
  let depth = 0;
  let replaced = false;

  for (const line of lines) {
    if (depth === 0 && /^\s*hangarBlk\s*:\s*t\s*=/i.test(line)) {
      if (hangarBlkRelPath) {
        filtered.push(`hangarBlk:t="${hangarBlkRelPath.replace(/\\/g, '/')}"`);
        replaced = true;
      }
      continue;
    }
    filtered.push(line);
    for (const ch of line) {
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
    }
  }

  if (hangarBlkRelPath && !replaced) {
    filtered.unshift(`hangarBlk:t="${hangarBlkRelPath.replace(/\\/g, '/')}"`);
  }

  atomicWriteFileSync(configPath, filtered.join(eol), 'utf8');
  return readConfigStatus(wtPath);
}
