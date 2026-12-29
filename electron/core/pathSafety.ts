import fs from 'node:fs';
import path from 'node:path';

export const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const INVALID_WIN_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/g;
const FORBIDDEN_SEGMENT_CHARS_RE = /[/\\:\0<>|"?*\x00-\x1f]/;

function normalizeForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function isInsideDir(baseDir: string, targetPath: string): boolean {
  const base = normalizeForCompare(baseDir);
  const target = normalizeForCompare(targetPath);
  const baseWithSep = base.endsWith(path.sep) ? base : base + path.sep;
  return target.startsWith(baseWithSep);
}

export function isSameOrInsideDir(baseDir: string, targetPath: string): boolean {
  const base = normalizeForCompare(baseDir);
  const target = normalizeForCompare(targetPath);
  if (target === base) return true;
  const baseWithSep = base.endsWith(path.sep) ? base : base + path.sep;
  return target.startsWith(baseWithSep);
}

export function assertInsideDir(baseDir: string, targetPath: string, label = 'Путь'): string {
  const resolved = path.resolve(targetPath);
  if (!isInsideDir(baseDir, resolved)) {
    throw new Error(`${label} выходит за пределы разрешённой папки.`);
  }
  return resolved;
}

export function assertSafeNameSegment(segment: string, label = 'Имя'): string {
  const trimmed = typeof segment === 'string' ? segment.trim() : '';
  if (!trimmed) {
    throw new Error(`${label} не может быть пустым.`);
  }
  if (trimmed === '.' || trimmed === '..') {
    throw new Error(`${label} содержит недопустимый переход каталога.`);
  }
  if (FORBIDDEN_SEGMENT_CHARS_RE.test(trimmed)) {
    throw new Error(`${label} содержит недопустимые символы.`);
  }
  if (/[. ]$/.test(segment)) {
    throw new Error(`${label} не может заканчиваться точкой или пробелом.`);
  }
  if (WINDOWS_RESERVED_NAME_RE.test(trimmed)) {
    throw new Error(`${label} является зарезервированным именем Windows.`);
  }
  return trimmed;
}

export function sanitizeWindowsName(raw: string, fallback = 'Mod'): string {
  let cleaned = String(raw ?? '')
    .replace(INVALID_WIN_CHARS_RE, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 72)
    .replace(/[\s.]+$/g, '');

  if (!cleaned) {
    cleaned = fallback;
  }
  if (WINDOWS_RESERVED_NAME_RE.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned;
}

export function atomicWriteFileSync(
  filePath: string,
  content: string | Buffer,
  encoding?: BufferEncoding,
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.wtmodhub.tmp`;
  try {
    if (typeof content === 'string') {
      fs.writeFileSync(tmpPath, content, encoding || 'utf8');
    } else {
      fs.writeFileSync(tmpPath, content);
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}
