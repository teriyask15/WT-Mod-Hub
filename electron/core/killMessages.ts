import fs from 'node:fs';
import path from 'node:path';
import type { KillMessageEntry, KillMessagesState } from './types.ts';
import { atomicWriteFileSync } from './pathSafety.ts';

const KNOWN_KEYS: { key: string; labelRu: string; labelEn: string }[] = [
  { key: 'exp_reasons/kill', labelRu: 'Самолёт уничтожен', labelEn: 'Aircraft destroyed' },
  { key: 'exp_reasons/kill_gm', labelRu: 'Наземная цель уничтожена', labelEn: 'Ground target destroyed' },
  { key: 'exp_reasons/kill_ship', labelRu: 'Корабль уничтожен', labelEn: 'Naval target destroyed' },
  { key: 'exp_reasons/severe_damage', labelRu: 'Фатальное повреждение', labelEn: 'Severe damage' },
  { key: 'exp_reasons/critical_hit', labelRu: 'Критическое повреждение', labelEn: 'Critical hit' },
  { key: 'exp_reasons/assist', labelRu: 'Помощь в уничтожении', labelEn: 'Kill assist' },
  { key: 'exp_reasons/hit', labelRu: 'Попадание', labelEn: 'Hit' },
];

export function parseCsvLine(line: string, delimiter = ';'): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

export function serializeCsvLine(cols: string[], delimiter = ';'): string {
  return cols.map((val) => `"${val.replace(/"/g, '""')}"`).join(delimiter);
}

function getCsvPaths(wtPath: string) {
  const csvPath = path.join(wtPath, 'lang', 'menu.csv');
  const backupPath = path.join(wtPath, 'lang', 'menu.csv.wtmodhub.bak');
  return { csvPath, backupPath };
}

function findColumnIndex(headers: string[], name: string): number {
  const target = `<${name.toLowerCase()}>`;
  return headers.findIndex((h) => h.trim().toLowerCase() === target);
}

export function readKillMessages(wtPath: string): KillMessagesState {
  const { csvPath, backupPath } = getCsvPaths(wtPath);
  const langExists = fs.existsSync(csvPath);
  const hasBackup = fs.existsSync(backupPath);

  if (!langExists) {
    return {
      langExists: false,
      csvPath,
      hasBackup,
      entries: KNOWN_KEYS.map((k) => ({ ...k, ru: '', en: '' })),
    };
  }

  const raw = fs.readFileSync(csvPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  if (lines.length === 0) {
    return { langExists: true, csvPath, hasBackup, entries: [] };
  }

  const headers = parseCsvLine(lines[0]);
  const enIdx = findColumnIndex(headers, 'English');
  const ruIdx = findColumnIndex(headers, 'Russian');

  const foundMap = new Map<string, { ru: string; en: string }>();
  const keySet = new Set(KNOWN_KEYS.map((k) => k.key));

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const id = cols[0];
    if (!keySet.has(id)) continue;
    foundMap.set(id, {
      ru: ruIdx >= 0 && ruIdx < cols.length ? cols[ruIdx] : '',
      en: enIdx >= 0 && enIdx < cols.length ? cols[enIdx] : '',
    });
  }

  const entries: KillMessageEntry[] = KNOWN_KEYS.map((meta) => {
    const vals = foundMap.get(meta.key) || { ru: '', en: '' };
    return { ...meta, ru: vals.ru, en: vals.en };
  });

  return { langExists: true, csvPath, hasBackup, entries };
}

export function saveKillMessages(
  wtPath: string,
  updates: Record<string, { ru?: string; en?: string }>,
): KillMessagesState {
  const { csvPath, backupPath } = getCsvPaths(wtPath);
  if (!fs.existsSync(csvPath)) {
    throw new Error('Файл lang/menu.csv не найден. Сначала включи testLocalization и один раз запусти War Thunder.');
  }

  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(csvPath, backupPath);
  }

  const raw = fs.readFileSync(csvPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  if (lines.length === 0) {
    throw new Error('Файл lang/menu.csv пуст.');
  }

  const headers = parseCsvLine(lines[0]);
  const enIdx = findColumnIndex(headers, 'English');
  const ruIdx = findColumnIndex(headers, 'Russian');

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const id = cols[0];
    const patch = updates[id];
    if (!patch) continue;

    let changed = false;
    if (patch.ru !== undefined && ruIdx >= 0) {
      while (cols.length <= ruIdx) cols.push('');
      cols[ruIdx] = patch.ru.replace(/[\r\n]+/g, ' ');
      changed = true;
    }
    if (patch.en !== undefined && enIdx >= 0) {
      while (cols.length <= enIdx) cols.push('');
      cols[enIdx] = patch.en.replace(/[\r\n]+/g, ' ');
      changed = true;
    }
    if (changed) {
      lines[i] = serializeCsvLine(cols);
    }
  }

  atomicWriteFileSync(csvPath, lines.join(eol), 'utf8');
  return readKillMessages(wtPath);
}

export function restoreKillMessages(wtPath: string): KillMessagesState {
  const { csvPath, backupPath } = getCsvPaths(wtPath);
  if (!fs.existsSync(backupPath)) {
    throw new Error('Резервная копия menu.csv.wtmodhub.bak не найдена.');
  }
  fs.copyFileSync(backupPath, csvPath);
  return readKillMessages(wtPath);
}
