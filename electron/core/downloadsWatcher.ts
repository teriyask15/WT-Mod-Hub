import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DetectedDownload } from './types.ts';

const WATCH_EXTS = ['.zip', '.rar', '.7z', '.bank'];
const TEMP_EXTS = ['.crdownload', '.part', '.tmp', '.opdownload'];

export class DownloadsWatcher {
  private watcher: fs.FSWatcher | null = null;
  private knownFiles = new Set<string>();
  private pendingTimers = new Map<string, NodeJS.Timeout>();
  private dir: string;
  private onDetected: (item: DetectedDownload) => void;

  constructor(dir: string, onDetected: (item: DetectedDownload) => void) {
    this.dir = dir;
    this.onDetected = onDetected;
  }

  start(): void {
    if (this.watcher) return;
    if (!fs.existsSync(this.dir)) return;

    this.knownFiles.clear();
    try {
      for (const name of fs.readdirSync(this.dir)) {
        this.knownFiles.add(name);
      }
    } catch {
      return;
    }

    try {
      this.watcher = fs.watch(this.dir, (_eventType, filename) => {
        if (!filename) return;
        const lower = filename.toLowerCase();
        if (TEMP_EXTS.some((ext) => lower.endsWith(ext))) return;
        if (!WATCH_EXTS.some((ext) => lower.endsWith(ext))) return;
        if (this.knownFiles.has(filename)) return;

        const existing = this.pendingTimers.get(filename);
        if (existing) clearTimeout(existing);

        const timer = setTimeout(() => {
          this.pendingTimers.delete(filename);
          const fullPath = path.join(this.dir, filename);
          if (!fs.existsSync(fullPath)) return;
          try {
            const stat = fs.statSync(fullPath);
            if (!stat.isFile() || stat.size <= 0) return;
            this.knownFiles.add(filename);
            this.onDetected({
              id: `dl-${crypto.randomUUID()}`,
              filePath: fullPath,
              filename,
              sizeBytes: stat.size,
            });
          } catch {
            // file may still be locked or moved
          }
        }, 1500);

        this.pendingTimers.set(filename, timer);
      });
      this.watcher.on('error', () => {
        this.stop();
      });
    } catch {
      this.watcher = null;
    }
  }

  stop(): void {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
  }
}
