import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import crypto from 'node:crypto';
import type {
  AppSettings,
  DetectedDownload,
  DownloadProgress,
  InstallResult,
  MetadataStore,
  OptimizeTgaResult,
  UpdateState,
  WtLivePageContext,
} from './core/types.ts';
import {
  cloneSkinBlkForVehicle,
  deleteSkin,
  detectWarThunderPath,
  getSkinsDirs,
  renameSkin,
  scanOtherMods,
  scanSkins,
  setSkinThumbnail,
  toggleSkin,
  validateWtPath,
} from './core/wtScanner.ts';
import {
  createConfigBackupOverwrite,
  readConfigStatus,
  restoreConfigBackup,
  setCustomHangar,
  setSoundModEnabled,
  setTestLocalization,
} from './core/configBlk.ts';
import { installArchiveToWt } from './core/archiveInstaller.ts';
import { optimizeSkinTgaToDds } from './core/tgaToDds.ts';
import {
  deleteSoundPack,
  listSoundPacks,
  toggleSoundPack,
} from './core/soundPacks.ts';
import {
  applyProfile,
  applyVanillaClean,
  deleteProfile,
  listProfiles,
  saveCurrentAsProfile,
} from './core/profiles.ts';
import { DownloadsWatcher } from './core/downloadsWatcher.ts';
import { BackgroundUpdater } from './core/updater.ts';
import { isWarThunderRunning } from './core/wtProcess.ts';
import { cleanUnusedSkinFiles, scanUnusedSkinFiles } from './core/skinCleaner.ts';
import {
  readKillMessages,
  restoreKillMessages,
  saveKillMessages,
} from './core/killMessages.ts';
import { parseSightBlk } from './core/sightParser.ts';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let downloadsWatcher: DownloadsWatcher | null = null;
let updater: BackgroundUpdater | null = null;
let wtProcessTimer: NodeJS.Timeout | null = null;
let lastWtRunning = false;
let latestPageContext: WtLivePageContext = {};

const DOWNLOADABLE_EXTS = ['.zip', '.rar', '.7z', '.bank'];

function getUserDataPath(...parts: string[]) {
  return path.join(app.getPath('userData'), ...parts);
}

function getSettingsPath() {
  return getUserDataPath('settings.json');
}

function getMetadataPath() {
  return getUserDataPath('metadata.json');
}

function getSoundPacksPath() {
  return getUserDataPath('sound-packs.json');
}

function getProfilesPath() {
  return getUserDataPath('profiles.json');
}

function getTempDownloadsDir() {
  const dir = getUserDataPath('temp-downloads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getThumbnailsDir() {
  const dir = getUserDataPath('thumbnails');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function loadSettings(): AppSettings {
  try {
    const p = getSettingsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as Partial<AppSettings>;
      if (parsed.wtPath && fs.existsSync(parsed.wtPath)) {
        return {
          wtPath: parsed.wtPath,
          watchDownloads: parsed.watchDownloads !== false,
          autoUpdate: parsed.autoUpdate !== false,
          minimizeToTray: parsed.minimizeToTray !== false,
        };
      }
    }
  } catch {
    // ignore corrupt settings
  }
  const detected = detectWarThunderPath();
  const settings: AppSettings = {
    wtPath: detected,
    watchDownloads: true,
    autoUpdate: true,
    minimizeToTray: true,
  };
  saveSettings(settings);
  return settings;
}

function saveSettings(settings: AppSettings) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
}

function loadMetadata(): MetadataStore {
  try {
    const p = getMetadataPath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8')) as MetadataStore;
    }
  } catch {
    // ignore
  }
  return {};
}

function saveMetadata(store: MetadataStore) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getMetadataPath(), JSON.stringify(store, null, 2), 'utf8');
}

function emitDownloadUpdate(payload: DownloadProgress) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('download:update', payload);
  }
}

function emitInstallCompleted(result: InstallResult) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('install:completed', result);
  }
}

function emitExternalDownload(item: DetectedDownload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('downloads:detected', item);
  }
}

function emitUpdaterStatus(state: UpdateState) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', state);
  }
}

function emitWtRunningStatus(running: boolean) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('wt:runningStatus', running);
  }
}

function syncDownloadsWatcher() {
  const settings = loadSettings();
  if (settings.watchDownloads) {
    if (!downloadsWatcher) {
      downloadsWatcher = new DownloadsWatcher(app.getPath('downloads'), (item) => {
        emitExternalDownload(item);
      });
    }
    downloadsWatcher.start();
  } else if (downloadsWatcher) {
    downloadsWatcher.stop();
  }
}

function syncUpdaterSchedule() {
  if (!updater) return;
  const settings = loadSettings();
  if (settings.autoUpdate !== false) {
    updater.startSchedule();
  } else {
    updater.stopSchedule();
  }
}

function startWtProcessMonitor() {
  const poll = async () => {
    const running = await isWarThunderRunning();
    if (running !== lastWtRunning) {
      lastWtRunning = running;
      emitWtRunningStatus(running);
    }
  };
  poll();
  wtProcessTimer = setInterval(poll, 5000);
}

function showAndFocusWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createSystemTray() {
  const iconCandidate = path.join(__dirname, '../build/icon.ico');
  if (!fs.existsSync(iconCandidate)) return;

  try {
    tray = new Tray(iconCandidate);
    tray.setToolTip('WT Mod Hub');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Открыть WT Mod Hub',
        click: () => showAndFocusWindow(),
      },
      {
        label: 'Проверить обновления',
        click: () => {
          updater?.checkAndDownloadInBackground().catch(() => {});
          showAndFocusWindow();
        },
      },
      { type: 'separator' },
      {
        label: 'Выход',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('click', () => showAndFocusWindow());
    tray.on('double-click', () => showAndFocusWindow());
  } catch {
    tray = null;
  }
}

function downloadImageToFile(urlStr: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      if (!urlStr || !/^https?:\/\//i.test(urlStr)) return resolve(undefined);
      const client = urlStr.startsWith('https:') ? https : http;
      const req = client.get(urlStr, { timeout: 10000 }, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          resolve(downloadImageToFile(res.headers.location));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          resolve(undefined);
          return;
        }
        const contentType = String(res.headers['content-type'] || '');
        const ext = contentType.includes('png')
          ? '.png'
          : contentType.includes('webp')
            ? '.webp'
            : '.jpg';
        const fileName = `${crypto.randomUUID()}${ext}`;
        const destPath = path.join(getThumbnailsDir(), fileName);
        const ws = fs.createWriteStream(destPath);
        res.pipe(ws);
        ws.on('finish', () => {
          ws.close();
          resolve(destPath);
        });
        ws.on('error', () => {
          try { fs.unlinkSync(destPath); } catch { /* ignore */ }
          resolve(undefined);
        });
      });
      req.on('error', () => resolve(undefined));
      req.on('timeout', () => {
        req.destroy();
        resolve(undefined);
      });
    } catch {
      resolve(undefined);
    }
  });
}

function setupWtLiveDownloadInterceptor() {
  const wtSession = session.fromPartition('persist:wtlive');
  wtSession.removeAllListeners('will-download');

  wtSession.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'mod_archive.zip';
    const lower = filename.toLowerCase();
    if (!DOWNLOADABLE_EXTS.some((ext) => lower.endsWith(ext))) {
      return;
    }

    const id = crypto.randomUUID();
    const savePath = path.join(getTempDownloadsDir(), `${id}_${filename}`);
    item.setSavePath(savePath);

    const capturedContext: WtLivePageContext = { ...latestPageContext };

    emitDownloadUpdate({
      id,
      filename,
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      status: 'downloading',
      message: 'Скачивание с WT Live…',
    });

    item.on('updated', (_e, state) => {
      if (state === 'progressing' && !item.isPaused()) {
        emitDownloadUpdate({
          id,
          filename,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          status: 'downloading',
          message: 'Скачивание с WT Live…',
        });
      }
    });

    item.once('done', async (_e, state) => {
      if (state !== 'completed') {
        emitDownloadUpdate({
          id,
          filename,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          status: 'error',
          message: state === 'cancelled' ? 'Загрузка отменена.' : 'Ошибка загрузки файла.',
        });
        try { fs.unlinkSync(savePath); } catch { /* ignore */ }
        return;
      }

      emitDownloadUpdate({
        id,
        filename,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        status: 'installing',
        message: 'Распаковка и установка в War Thunder…',
      });

      const settings = loadSettings();
      if (!settings.wtPath || !fs.existsSync(settings.wtPath)) {
        emitDownloadUpdate({
          id,
          filename,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          status: 'error',
          message: 'Не указана папка War Thunder! Открой вкладку «Настройки».',
        });
        return;
      }

      let thumbnailPath: string | undefined;
      if (capturedContext.imageUrl) {
        thumbnailPath = await downloadImageToFile(capturedContext.imageUrl);
      }

      const metadataStore = loadMetadata();
      const result = await installArchiveToWt(savePath, settings.wtPath, {
        title: capturedContext.title,
        sourceUrl: capturedContext.pageUrl,
        thumbnailPath,
        metadataStore,
        soundPacksStorePath: getSoundPacksPath(),
      });

      if (result.ok) {
        saveMetadata(metadataStore);
      }

      try {
        fs.unlinkSync(savePath);
      } catch {
        // ignore cleanup
      }

      emitDownloadUpdate({
        id,
        filename,
        receivedBytes: item.getTotalBytes(),
        totalBytes: item.getTotalBytes(),
        status: result.ok ? 'done' : 'error',
        message: result.message,
        installResult: result,
      });

      if (result.ok) {
        emitInstallCompleted(result);
      }
    });
  });
}

function registerIpcHandlers() {
  ipcMain.handle('wt:isRunning', () => isWarThunderRunning());

  ipcMain.handle('settings:get', () => loadSettings());

  ipcMain.handle('settings:setWtPath', (_e, newPath: string) => {
    const prev = loadSettings();
    saveSettings({ ...prev, wtPath: newPath });
    return validateWtPath(newPath);
  });

  ipcMain.handle('settings:setWatchDownloads', (_e, enabled: boolean) => {
    const prev = loadSettings();
    const next: AppSettings = { ...prev, watchDownloads: enabled };
    saveSettings(next);
    syncDownloadsWatcher();
    return next;
  });

  ipcMain.handle('settings:setAutoUpdate', (_e, enabled: boolean) => {
    const prev = loadSettings();
    const next: AppSettings = { ...prev, autoUpdate: enabled };
    saveSettings(next);
    syncUpdaterSchedule();
    return next;
  });

  ipcMain.handle('settings:setMinimizeToTray', (_e, enabled: boolean) => {
    const prev = loadSettings();
    const next: AppSettings = { ...prev, minimizeToTray: enabled };
    saveSettings(next);
    return next;
  });

  ipcMain.handle('settings:detectWtPath', () => {
    const found = detectWarThunderPath();
    if (found) {
      const prev = loadSettings();
      saveSettings({ ...prev, wtPath: found });
    }
    return validateWtPath(found);
  });

  ipcMain.handle('settings:validate', (_e, wtPath?: string) => {
    const target = wtPath ?? loadSettings().wtPath;
    return validateWtPath(target);
  });

  ipcMain.handle('updater:getStatus', () => updater?.getState() || null);
  ipcMain.handle('updater:check', async () => {
    if (!updater) return null;
    return updater.checkAndDownloadInBackground();
  });
  ipcMain.handle('updater:install', () => {
    isQuitting = true;
    return updater?.installDownloadedUpdate() || false;
  });

  ipcMain.handle('dialog:pickFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Выбери папку War Thunder',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:pickArchives', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Выбери архив мода (.zip, .rar, .7z, .bank)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Архивы модов', extensions: ['zip', 'rar', '7z', 'bank'] },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    });
    if (res.canceled) return [];
    return res.filePaths;
  });

  ipcMain.handle('dialog:pickImage', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Выбери обложку для скина (.png, .jpg, .webp)',
      properties: ['openFile'],
      filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('wtlive:setPageContext', (_e, ctx: WtLivePageContext) => {
    latestPageContext = {
      title: ctx.title?.trim() || latestPageContext.title,
      imageUrl: ctx.imageUrl || latestPageContext.imageUrl,
      pageUrl: ctx.pageUrl || latestPageContext.pageUrl,
    };
  });

  ipcMain.handle('skins:list', () => {
    const { wtPath } = loadSettings();
    if (!wtPath || !fs.existsSync(wtPath)) return [];
    return scanSkins(wtPath, loadMetadata(), getThumbnailsDir());
  });

  ipcMain.handle('skins:toggle', (_e, folderName: string, enable: boolean) => {
    const { wtPath } = loadSettings();
    toggleSkin(wtPath, folderName, enable);
    return scanSkins(wtPath, loadMetadata(), getThumbnailsDir());
  });

  ipcMain.handle(
    'skins:bulkToggle',
    (_e, items: { folderName: string; enabled: boolean }[], targetEnable: boolean) => {
      const { wtPath } = loadSettings();
      for (const item of items) {
        if (item.enabled !== targetEnable) {
          try {
            toggleSkin(wtPath, item.folderName, targetEnable);
          } catch {
            // ignore individual errors
          }
        }
      }
      return scanSkins(wtPath, loadMetadata(), getThumbnailsDir());
    },
  );

  ipcMain.handle('skins:bulkDelete', (_e, items: { folderName: string; enabled: boolean }[]) => {
    const { wtPath } = loadSettings();
    const metadata = loadMetadata();
    for (const item of items) {
      try {
        deleteSkin(wtPath, item.folderName, item.enabled, metadata);
      } catch {
        // ignore individual errors
      }
    }
    saveMetadata(metadata);
    return scanSkins(wtPath, metadata, getThumbnailsDir());
  });

  ipcMain.handle('skins:rename', (_e, oldName: string, newName: string, enabled: boolean) => {
    const { wtPath } = loadSettings();
    const metadata = loadMetadata();
    renameSkin(wtPath, oldName, newName, enabled, metadata);
    saveMetadata(metadata);
    return scanSkins(wtPath, metadata, getThumbnailsDir());
  });

  ipcMain.handle('skins:delete', (_e, folderName: string, enabled: boolean) => {
    const { wtPath } = loadSettings();
    const metadata = loadMetadata();
    deleteSkin(wtPath, folderName, enabled, metadata);
    saveMetadata(metadata);
    return scanSkins(wtPath, metadata, getThumbnailsDir());
  });

  ipcMain.handle('skins:setThumbnail', (_e, folderName: string, imagePath: string) => {
    const { wtPath } = loadSettings();
    const metadata = loadMetadata();
    setSkinThumbnail(folderName, imagePath, metadata, getThumbnailsDir());
    saveMetadata(metadata);
    return scanSkins(wtPath, metadata, getThumbnailsDir());
  });

  ipcMain.handle('skins:optimizeTga', (_e, folderName: string, enabled: boolean) => {
    const { wtPath } = loadSettings();
    const { enabledDir, disabledDir } = getSkinsDirs(wtPath);
    const folderPath = path.join(enabled ? enabledDir : disabledDir, folderName);
    const result = optimizeSkinTgaToDds(folderPath, folderName);
    return { result, skins: scanSkins(wtPath, loadMetadata(), getThumbnailsDir()) };
  });

  ipcMain.handle('skins:optimizeAllTga', () => {
    const { wtPath } = loadSettings();
    const currentSkins = scanSkins(wtPath, loadMetadata());
    const results: OptimizeTgaResult[] = [];
    for (const skin of currentSkins) {
      if (!skin.hasHeavyTga) continue;
      results.push(optimizeSkinTgaToDds(skin.folderPath, skin.folderName));
    }
    return { results, skins: scanSkins(wtPath, loadMetadata(), getThumbnailsDir()) };
  });

  ipcMain.handle('skins:scanUnused', () => {
    const { wtPath } = loadSettings();
    if (!wtPath || !fs.existsSync(wtPath)) return [];
    return scanUnusedSkinFiles(wtPath);
  });

  ipcMain.handle('skins:cleanUnused', (_e, paths: string[]) => {
    const { wtPath } = loadSettings();
    const result = cleanUnusedSkinFiles(wtPath, paths);
    return {
      result,
      skins: scanSkins(wtPath, loadMetadata(), getThumbnailsDir()),
      unused: scanUnusedSkinFiles(wtPath),
    };
  });

  ipcMain.handle(
    'skins:cloneBlk',
    (_e, folderName: string, enabled: boolean, sourceBlkName: string, targetVehicleId: string) => {
      const { wtPath } = loadSettings();
      const createdBlk = cloneSkinBlkForVehicle(
        wtPath,
        folderName,
        enabled,
        sourceBlkName,
        targetVehicleId,
      );
      return { createdBlk, skins: scanSkins(wtPath, loadMetadata(), getThumbnailsDir()) };
    },
  );

  ipcMain.handle('mods:installArchives', async (_e, filePaths: string[]) => {
    const { wtPath } = loadSettings();
    if (!wtPath || !fs.existsSync(wtPath)) {
      return [
        {
          ok: false,
          modType: 'unknown',
          installedNames: [],
          targetDir: '',
          vehicleIds: [],
          message: 'Не указана папка War Thunder!',
        } satisfies InstallResult,
      ];
    }

    const metadata = loadMetadata();
    const results: InstallResult[] = [];
    for (const filePath of filePaths) {
      const res = await installArchiveToWt(filePath, wtPath, {
        metadataStore: metadata,
        soundPacksStorePath: getSoundPacksPath(),
      });
      results.push(res);
      if (res.ok) {
        emitInstallCompleted(res);
      }
    }
    saveMetadata(metadata);
    return results;
  });

  ipcMain.handle('mods:scanOther', () => {
    const { wtPath } = loadSettings();
    if (!wtPath || !fs.existsSync(wtPath)) {
      return { sounds: [], sights: [], missions: [], hangars: [] };
    }
    return scanOtherMods(wtPath);
  });

  ipcMain.handle('mods:deleteFile', (_e, fullPath: string) => {
    const { wtPath } = loadSettings();
    const resolvedTarget = path.resolve(fullPath);
    const resolvedWt = path.resolve(wtPath);
    if (!wtPath || !resolvedTarget.startsWith(resolvedWt)) {
      throw new Error('Недопустимый путь для удаления.');
    }
    if (fs.existsSync(resolvedTarget)) {
      fs.rmSync(resolvedTarget, { force: true });
    }
    return scanOtherMods(wtPath);
  });

  // Sight parser
  ipcMain.handle('sights:parse', (_e, fullPath: string) => {
    const { wtPath } = loadSettings();
    const resolvedTarget = path.resolve(fullPath);
    const resolvedWt = path.resolve(wtPath);
    if (!wtPath || !resolvedTarget.startsWith(resolvedWt)) {
      throw new Error('Недопустимый путь к прицелу.');
    }
    return parseSightBlk(resolvedTarget);
  });

  // Sound Packs
  ipcMain.handle('soundPacks:list', () => {
    const { wtPath } = loadSettings();
    if (!wtPath || !fs.existsSync(wtPath)) return [];
    return listSoundPacks(wtPath, getSoundPacksPath());
  });

  ipcMain.handle('soundPacks:toggle', (_e, packId: string, enabled: boolean) => {
    const { wtPath } = loadSettings();
    return toggleSoundPack(packId, enabled, wtPath, getSoundPacksPath());
  });

  ipcMain.handle('soundPacks:delete', (_e, packId: string) => {
    const { wtPath } = loadSettings();
    return deleteSoundPack(packId, wtPath, getSoundPacksPath());
  });

  // Profiles
  ipcMain.handle('profiles:list', () => listProfiles(getProfilesPath()));

  ipcMain.handle('profiles:save', (_e, name: string, description: string) => {
    const { wtPath } = loadSettings();
    return saveCurrentAsProfile(name, description, wtPath, getSoundPacksPath(), getProfilesPath());
  });

  ipcMain.handle('profiles:apply', (_e, profileId: string) => {
    const { wtPath } = loadSettings();
    const target = listProfiles(getProfilesPath()).find((p) => p.id === profileId);
    if (!target) throw new Error('Профиль не найден.');
    applyProfile(target, wtPath, getSoundPacksPath());
    return true;
  });

  ipcMain.handle('profiles:vanilla', () => {
    const { wtPath } = loadSettings();
    applyVanillaClean(wtPath, getSoundPacksPath());
    return true;
  });

  ipcMain.handle('profiles:delete', (_e, profileId: string) => {
    return deleteProfile(profileId, getProfilesPath());
  });

  // Kill messages (lang/menu.csv)
  ipcMain.handle('killMsg:read', () => {
    const { wtPath } = loadSettings();
    return readKillMessages(wtPath);
  });

  ipcMain.handle(
    'killMsg:save',
    (_e, updates: Record<string, { ru?: string; en?: string }>) => {
      const { wtPath } = loadSettings();
      return saveKillMessages(wtPath, updates);
    },
  );

  ipcMain.handle('killMsg:restore', () => {
    const { wtPath } = loadSettings();
    return restoreKillMessages(wtPath);
  });

  // config.blk
  ipcMain.handle('config:get', () => {
    const { wtPath } = loadSettings();
    return readConfigStatus(wtPath);
  });

  ipcMain.handle('config:setSoundMod', (_e, enabled: boolean) => {
    const { wtPath } = loadSettings();
    return setSoundModEnabled(wtPath, enabled);
  });

  ipcMain.handle('config:setTestLocalization', (_e, enabled: boolean) => {
    const { wtPath } = loadSettings();
    return setTestLocalization(wtPath, enabled);
  });

  ipcMain.handle('config:setHangar', (_e, hangarBlkRelPath: string | null) => {
    const { wtPath } = loadSettings();
    return setCustomHangar(wtPath, hangarBlkRelPath);
  });

  ipcMain.handle('config:backup', () => {
    const { wtPath } = loadSettings();
    createConfigBackupOverwrite(wtPath);
    return readConfigStatus(wtPath);
  });

  ipcMain.handle('config:restore', () => {
    const { wtPath } = loadSettings();
    return restoreConfigBackup(wtPath);
  });

  ipcMain.handle('shell:openPath', async (_e, targetPath: string) => {
    if (!targetPath) return;
    if (!fs.existsSync(targetPath)) {
      fs.mkdirSync(targetPath, { recursive: true });
    }
    await shell.openPath(targetPath);
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('shell:openWtSubdir', async (_e, subdir: string) => {
    const { wtPath } = loadSettings();
    if (!wtPath) return;
    const allowed = new Set(['UserSkins', 'UserSights', 'UserMissions', 'sound/mod', 'lang', '']);
    if (!allowed.has(subdir)) return;
    const target = subdir ? path.join(wtPath, subdir) : wtPath;
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
    await shell.openPath(target);
  });
}

function createWindow() {
  const iconCandidate = path.join(__dirname, '../build/icon.ico');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0E0E10',
    title: 'WT Mod Hub',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('close', (e) => {
    const settings = loadSettings();
    if (!isQuitting && settings.minimizeToTray !== false && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  updater = new BackgroundUpdater(
    app.getVersion(),
    getUserDataPath('updates'),
    (state) => emitUpdaterStatus(state),
    () => {
      isQuitting = true;
      app.quit();
    },
  );
  setupWtLiveDownloadInterceptor();
  registerIpcHandlers();
  createWindow();
  createSystemTray();
  syncDownloadsWatcher();
  syncUpdaterSchedule();
  startWtProcessMonitor();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  downloadsWatcher?.stop();
  updater?.stopSchedule();
  if (wtProcessTimer) {
    clearInterval(wtProcessTimer);
    wtProcessTimer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
