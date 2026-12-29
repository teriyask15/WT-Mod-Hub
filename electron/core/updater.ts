import { spawn } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import type { UpdateState } from './types.ts';

export const GITHUB_OWNER = 'teriyask15';
export const GITHUB_REPO = 'WT-Mod-Hub';

export interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: GitHubAsset[];
}

function parseSemver(version: string): [number, number, number] {
  const clean = version.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(remoteTag: string, currentVersion: string): boolean {
  const [rMaj, rMin, rPat] = parseSemver(remoteTag);
  const [cMaj, cMin, cPat] = parseSemver(currentVersion);
  if (rMaj !== cMaj) return rMaj > cMaj;
  if (rMin !== cMin) return rMin > cMin;
  return rPat > cPat;
}

export function selectWindowsAsset(
  assets: GitHubAsset[],
  preferPortable: boolean,
): GitHubAsset | null {
  const exeAssets = assets.filter((a) => a.name.toLowerCase().endsWith('.exe'));
  if (exeAssets.length === 0) return null;

  if (preferPortable) {
    const portable = exeAssets.find((a) => a.name.toLowerCase().includes('portable'));
    if (portable) return portable;
  } else {
    const setup = exeAssets.find((a) => a.name.toLowerCase().includes('setup'));
    if (setup) return setup;
  }
  return exeAssets[0];
}

const MIN_EXE_BYTES = 64 * 1024;
const MAX_REDIRECTS = 5;

export function verifyDownloadedExe(
  filePath: string,
  expectedSize?: number,
): { ok: boolean; reason?: string } {
  try {
    if (!fs.existsSync(filePath)) {
      return { ok: false, reason: 'Скачанный файл обновления не найден.' };
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return { ok: false, reason: 'Скачанный объект не является файлом.' };
    }
    if (stat.size < MIN_EXE_BYTES) {
      return { ok: false, reason: 'Файл обновления слишком мал или повреждён.' };
    }
    if (expectedSize && expectedSize > 0 && stat.size !== expectedSize) {
      return {
        ok: false,
        reason: `Размер файла обновления не совпадает (${stat.size} != ${expectedSize}).`,
      };
    }
    const fd = fs.openSync(filePath, 'r');
    try {
      const magic = Buffer.alloc(2);
      const read = fs.readSync(fd, magic, 0, 2, 0);
      if (read < 2 || magic[0] !== 0x4d || magic[1] !== 0x5a) {
        return { ok: false, reason: 'Некорректная сигнатура исполняемого файла (ожидался MZ).' };
      }
    } finally {
      fs.closeSync(fd);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

function httpsGetJson<T>(
  url: string,
  userAgent: string,
  redirectsLeft = MAX_REDIRECTS,
): Promise<{ status: number; data: T | null }> {
  return new Promise((resolve, reject) => {
    if (redirectsLeft <= 0) {
      reject(new Error('Слишком много редиректов'));
      return;
    }
    const req = https.get(
      url,
      {
        timeout: 15000,
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/vnd.github+json',
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, url);
            if (nextUrl.protocol !== 'https:') {
              reject(new Error('Запрещён редирект на небезопасный протокол (не HTTPS).'));
              return;
            }
            httpsGetJson<T>(nextUrl.toString(), userAgent, redirectsLeft - 1).then(resolve, reject);
          } catch (err) {
            reject(err);
          }
          return;
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (status === 404) {
            resolve({ status: 404, data: null });
            return;
          }
          if (status < 200 || status >= 300) {
            reject(new Error(`GitHub API HTTP ${status}`));
            return;
          }
          try {
            resolve({ status, data: JSON.parse(raw) as T });
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Таймаут запроса к GitHub'));
    });
  });
}

function downloadFileWithRedirects(
  url: string,
  destPath: string,
  userAgent: string,
  onProgress: (received: number, total: number) => void,
  redirectsLeft = MAX_REDIRECTS,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (redirectsLeft <= 0) {
      reject(new Error('Слишком много редиректов'));
      return;
    }
    const partPath = `${destPath}.part`;
    const cleanupPart = () => {
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // ignore
      }
    };

    const req = https.get(
      url,
      {
        timeout: 30000,
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/octet-stream',
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, url);
            if (nextUrl.protocol !== 'https:') {
              reject(new Error('Запрещён редирект на небезопасный протокол (не HTTPS).'));
              return;
            }
            downloadFileWithRedirects(
              nextUrl.toString(),
              destPath,
              userAgent,
              onProgress,
              redirectsLeft - 1,
            ).then(resolve, reject);
          } catch (err) {
            reject(err);
          }
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`Ошибка скачивания обновления: HTTP ${status}`));
          return;
        }

        const total = Number.parseInt(String(res.headers['content-length'] || '0'), 10) || 0;
        let received = 0;
        const ws = fs.createWriteStream(partPath);
        let lastEmit = 0;

        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          const now = Date.now();
          if (now - lastEmit > 150 || received === total) {
            lastEmit = now;
            onProgress(received, total);
          }
        });

        res.on('error', (err) => {
          ws.destroy();
          cleanupPart();
          reject(err);
        });

        res.pipe(ws);
        ws.on('finish', () => {
          ws.close(() => {
            try {
              if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
              fs.renameSync(partPath, destPath);
              resolve(destPath);
            } catch (err) {
              cleanupPart();
              reject(err);
            }
          });
        });
        ws.on('error', (err) => {
          cleanupPart();
          reject(err);
        });
      },
    );
    req.on('error', (err) => {
      cleanupPart();
      reject(err);
    });
    req.on('timeout', () => {
      cleanupPart();
      req.destroy(new Error('Таймаут скачивания обновления'));
    });
  });
}

export class BackgroundUpdater {
  private currentVersion: string;
  private updatesDir: string;
  private onStatus: (state: UpdateState) => void;
  private onQuitForInstall: () => void;
  private state: UpdateState;
  private startupTimer: NodeJS.Timeout | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private inFlight = false;

  constructor(
    currentVersion: string,
    updatesDir: string,
    onStatus: (state: UpdateState) => void,
    onQuitForInstall: () => void,
  ) {
    this.currentVersion = currentVersion;
    this.updatesDir = updatesDir;
    this.onStatus = onStatus;
    this.onQuitForInstall = onQuitForInstall;
    this.state = {
      status: 'idle',
      currentVersion,
      message: 'Ожидание проверки…',
    };
  }

  getState(): UpdateState {
    return this.state;
  }

  private setState(next: UpdateState) {
    this.state = next;
    this.onStatus(next);
  }

  startSchedule(): void {
    this.stopSchedule();
    this.startupTimer = setTimeout(() => {
      this.checkAndDownloadInBackground().catch(() => {});
    }, 6000);
    // Check every 4 hours
    this.intervalTimer = setInterval(
      () => {
        this.checkAndDownloadInBackground().catch(() => {});
      },
      4 * 60 * 60 * 1000,
    );
  }

  stopSchedule(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  async checkAndDownloadInBackground(): Promise<UpdateState> {
    if (this.inFlight) return this.state;
    this.inFlight = true;
    const ua = `WT-Mod-Hub/${this.currentVersion}`;

    try {
      this.setState({
        status: 'checking',
        currentVersion: this.currentVersion,
        message: 'Проверка обновлений на GitHub…',
      });

      const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
      const res = await httpsGetJson<GitHubReleaseResponse>(apiUrl, ua);

      if (res.status === 404 || !res.data || !res.data.tag_name) {
        this.setState({
          status: 'up-to-date',
          currentVersion: this.currentVersion,
          message: 'Релизов пока нет — установлена актуальная версия.',
        });
        return this.state;
      }

      const latestTag = res.data.tag_name;
      const latestVersion = latestTag.replace(/^v/i, '');
      const releaseUrl =
        res.data.html_url || `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

      if (!isNewerVersion(latestTag, this.currentVersion)) {
        this.setState({
          status: 'up-to-date',
          currentVersion: this.currentVersion,
          latestVersion,
          releaseUrl,
          message: `Установлена последняя версия (v${this.currentVersion}).`,
        });
        return this.state;
      }

      // Prefer portable build unless installed under Programs directory
      const preferPortable = !process.execPath.toLowerCase().includes('appdata\\local\\programs');
      const asset = selectWindowsAsset(res.data.assets || [], preferPortable);
      if (!asset) {
        this.setState({
          status: 'error',
          currentVersion: this.currentVersion,
          latestVersion,
          releaseUrl,
          message: `Найдена v${latestVersion}, но .exe файл не прикреплён к релизу.`,
        });
        return this.state;
      }

      fs.mkdirSync(this.updatesDir, { recursive: true });
      const destPath = path.join(this.updatesDir, path.basename(asset.name));

      // Reuse already-downloaded file if size and PE header match
      if (fs.existsSync(destPath)) {
        const cachedCheck = verifyDownloadedExe(destPath, asset.size);
        if (cachedCheck.ok && asset.size > 0) {
          const stat = fs.statSync(destPath);
          this.setState({
            status: 'ready',
            currentVersion: this.currentVersion,
            latestVersion,
            releaseUrl,
            releaseNotes: res.data.body || '',
            progress: 100,
            receivedBytes: stat.size,
            totalBytes: asset.size,
            downloadedPath: destPath,
            message: `Обновление v${latestVersion} готово к установке!`,
          });
          return this.state;
        }
      }

      this.setState({
        status: 'downloading',
        currentVersion: this.currentVersion,
        latestVersion,
        releaseUrl,
        releaseNotes: res.data.body || '',
        progress: 0,
        receivedBytes: 0,
        totalBytes: asset.size || 0,
        message: `Скачивание обновления v${latestVersion} в фоне…`,
      });

      const savedPath = await downloadFileWithRedirects(
        asset.browser_download_url,
        destPath,
        ua,
        (received, total) => {
          const pct = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
          this.setState({
            status: 'downloading',
            currentVersion: this.currentVersion,
            latestVersion,
            releaseUrl,
            releaseNotes: res.data?.body || '',
            progress: pct,
            receivedBytes: received,
            totalBytes: total,
            message: `Скачивание обновления v${latestVersion}… ${pct}%`,
          });
        },
      );

      const integrity = verifyDownloadedExe(savedPath, asset.size);
      if (!integrity.ok) {
        try { fs.unlinkSync(savedPath); } catch { /* ignore */ }
        this.setState({
          status: 'error',
          currentVersion: this.currentVersion,
          latestVersion,
          releaseUrl,
          message: `Проверка обновления не пройдена: ${integrity.reason}`,
        });
        return this.state;
      }

      this.setState({
        status: 'ready',
        currentVersion: this.currentVersion,
        latestVersion,
        releaseUrl,
        releaseNotes: res.data.body || '',
        progress: 100,
        downloadedPath: savedPath,
        message: `Обновление v${latestVersion} скачано и готово к установке!`,
      });
      return this.state;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setState({
        status: 'error',
        currentVersion: this.currentVersion,
        message: `Не удалось проверить обновления: ${msg}`,
      });
      return this.state;
    } finally {
      this.inFlight = false;
    }
  }

  installDownloadedUpdate(): boolean {
    const filePath = this.state.downloadedPath;
    if (!filePath || !verifyDownloadedExe(filePath).ok) return false;

    const portableTarget = process.env.PORTABLE_EXECUTABLE_FILE;
    if (portableTarget && fs.existsSync(portableTarget)) {
      const scriptPath = path.join(os.tmpdir(), `wtmodhub-update-${Date.now()}.cmd`);
      // Use env vars instead of interpolating paths into script body to prevent CMD injection
      const bat = [
        '@echo off',
        'setlocal',
        'set /a RETRIES=0',
        ':retry',
        'timeout /t 1 /nobreak >nul',
        'move /Y "%WTMH_SRC%" "%WTMH_DST%" >nul 2>&1',
        'if not errorlevel 1 goto launch',
        'set /a RETRIES+=1',
        'if %RETRIES% LSS 15 goto retry',
        'goto cleanup',
        ':launch',
        'start "" "%WTMH_DST%"',
        ':cleanup',
        'del "%~f0"',
      ].join('\r\n');
      fs.writeFileSync(scriptPath, bat, 'utf8');
      spawn('cmd.exe', ['/c', scriptPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: {
          ...process.env,
          WTMH_SRC: filePath,
          WTMH_DST: portableTarget,
        },
      }).unref();
    } else {
      spawn(filePath, [], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    }

    this.onQuitForInstall();
    return true;
  }
}
