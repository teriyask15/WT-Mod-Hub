import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AppSettings,
  ConfigStatus,
  DetectedDownload,
  DownloadProgress,
  InstallResult,
  ModInventory,
  ModProfile,
  OptimizeTgaResult,
  SkinEntry,
  SoundPackEntry,
  UpdateState,
  WtLivePageContext,
  WtValidation,
} from './core/types.ts';

export interface WtApi {
  getSettings(): Promise<AppSettings>;
  setWtPath(newPath: string): Promise<WtValidation>;
  setWatchDownloads(enabled: boolean): Promise<AppSettings>;
  setAutoUpdate(enabled: boolean): Promise<AppSettings>;
  getUpdateStatus(): Promise<UpdateState | null>;
  checkForUpdates(): Promise<UpdateState | null>;
  installUpdate(): Promise<boolean>;
  detectWtPath(): Promise<WtValidation>;
  validateWtPath(wtPath?: string): Promise<WtValidation>;
  pickFolder(): Promise<string | null>;
  pickArchives(): Promise<string[]>;
  pickImage(): Promise<string | null>;
  getPathForFile(file: File): string;

  setPageContext(ctx: WtLivePageContext): Promise<void>;

  listSkins(): Promise<SkinEntry[]>;
  toggleSkin(folderName: string, enable: boolean): Promise<SkinEntry[]>;
  renameSkin(oldName: string, newName: string, enabled: boolean): Promise<SkinEntry[]>;
  deleteSkin(folderName: string, enabled: boolean): Promise<SkinEntry[]>;
  setSkinThumbnail(folderName: string, imagePath: string): Promise<SkinEntry[]>;
  optimizeSkinTga(
    folderName: string,
    enabled: boolean,
  ): Promise<{ result: OptimizeTgaResult; skins: SkinEntry[] }>;
  optimizeAllTga(): Promise<{ results: OptimizeTgaResult[]; skins: SkinEntry[] }>;
  cloneSkinBlk(
    folderName: string,
    enabled: boolean,
    sourceBlkName: string,
    targetVehicleId: string,
  ): Promise<{ createdBlk: string; skins: SkinEntry[] }>;

  installArchives(filePaths: string[]): Promise<InstallResult[]>;
  scanOtherMods(): Promise<ModInventory>;
  deleteModFile(fullPath: string): Promise<ModInventory>;

  listSoundPacks(): Promise<SoundPackEntry[]>;
  toggleSoundPack(packId: string, enabled: boolean): Promise<SoundPackEntry[]>;
  deleteSoundPack(packId: string): Promise<SoundPackEntry[]>;

  listProfiles(): Promise<ModProfile[]>;
  saveProfile(name: string, description: string): Promise<ModProfile[]>;
  applyProfile(profileId: string): Promise<boolean>;
  applyVanillaClean(): Promise<boolean>;
  deleteProfile(profileId: string): Promise<ModProfile[]>;

  getConfig(): Promise<ConfigStatus>;
  setSoundMod(enabled: boolean): Promise<ConfigStatus>;
  setHangar(hangarBlkRelPath: string | null): Promise<ConfigStatus>;
  backupConfig(): Promise<ConfigStatus>;
  restoreConfig(): Promise<ConfigStatus>;

  openPath(targetPath: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  openWtSubdir(subdir: string): Promise<void>;

  onDownloadUpdate(cb: (payload: DownloadProgress) => void): () => void;
  onInstallCompleted(cb: (result: InstallResult) => void): () => void;
  onExternalDownloadDetected(cb: (item: DetectedDownload) => void): () => void;
  onUpdaterStatus(cb: (state: UpdateState) => void): () => void;
}

const api: WtApi = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setWtPath: (newPath) => ipcRenderer.invoke('settings:setWtPath', newPath),
  setWatchDownloads: (enabled) => ipcRenderer.invoke('settings:setWatchDownloads', enabled),
  setAutoUpdate: (enabled) => ipcRenderer.invoke('settings:setAutoUpdate', enabled),
  getUpdateStatus: () => ipcRenderer.invoke('updater:getStatus'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  detectWtPath: () => ipcRenderer.invoke('settings:detectWtPath'),
  validateWtPath: (wtPath) => ipcRenderer.invoke('settings:validate', wtPath),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickArchives: () => ipcRenderer.invoke('dialog:pickArchives'),
  pickImage: () => ipcRenderer.invoke('dialog:pickImage'),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  setPageContext: (ctx) => ipcRenderer.invoke('wtlive:setPageContext', ctx),

  listSkins: () => ipcRenderer.invoke('skins:list'),
  toggleSkin: (folderName, enable) => ipcRenderer.invoke('skins:toggle', folderName, enable),
  renameSkin: (oldName, newName, enabled) =>
    ipcRenderer.invoke('skins:rename', oldName, newName, enabled),
  deleteSkin: (folderName, enabled) => ipcRenderer.invoke('skins:delete', folderName, enabled),
  setSkinThumbnail: (folderName, imagePath) =>
    ipcRenderer.invoke('skins:setThumbnail', folderName, imagePath),
  optimizeSkinTga: (folderName, enabled) =>
    ipcRenderer.invoke('skins:optimizeTga', folderName, enabled),
  optimizeAllTga: () => ipcRenderer.invoke('skins:optimizeAllTga'),
  cloneSkinBlk: (folderName, enabled, sourceBlkName, targetVehicleId) =>
    ipcRenderer.invoke('skins:cloneBlk', folderName, enabled, sourceBlkName, targetVehicleId),

  installArchives: (filePaths) => ipcRenderer.invoke('mods:installArchives', filePaths),
  scanOtherMods: () => ipcRenderer.invoke('mods:scanOther'),
  deleteModFile: (fullPath) => ipcRenderer.invoke('mods:deleteFile', fullPath),

  listSoundPacks: () => ipcRenderer.invoke('soundPacks:list'),
  toggleSoundPack: (packId, enabled) => ipcRenderer.invoke('soundPacks:toggle', packId, enabled),
  deleteSoundPack: (packId) => ipcRenderer.invoke('soundPacks:delete', packId),

  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  saveProfile: (name, description) => ipcRenderer.invoke('profiles:save', name, description),
  applyProfile: (profileId) => ipcRenderer.invoke('profiles:apply', profileId),
  applyVanillaClean: () => ipcRenderer.invoke('profiles:vanilla'),
  deleteProfile: (profileId) => ipcRenderer.invoke('profiles:delete', profileId),

  getConfig: () => ipcRenderer.invoke('config:get'),
  setSoundMod: (enabled) => ipcRenderer.invoke('config:setSoundMod', enabled),
  setHangar: (hangarBlkRelPath) => ipcRenderer.invoke('config:setHangar', hangarBlkRelPath),
  backupConfig: () => ipcRenderer.invoke('config:backup'),
  restoreConfig: () => ipcRenderer.invoke('config:restore'),

  openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openWtSubdir: (subdir) => ipcRenderer.invoke('shell:openWtSubdir', subdir),

  onDownloadUpdate: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: DownloadProgress) => cb(payload);
    ipcRenderer.on('download:update', handler);
    return () => ipcRenderer.removeListener('download:update', handler);
  },
  onInstallCompleted: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, result: InstallResult) => cb(result);
    ipcRenderer.on('install:completed', handler);
    return () => ipcRenderer.removeListener('install:completed', handler);
  },
  onExternalDownloadDetected: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, item: DetectedDownload) => cb(item);
    ipcRenderer.on('downloads:detected', handler);
    return () => ipcRenderer.removeListener('downloads:detected', handler);
  },
  onUpdaterStatus: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: UpdateState) => cb(state);
    ipcRenderer.on('updater:status', handler);
    return () => ipcRenderer.removeListener('updater:status', handler);
  },
};

contextBridge.exposeInMainWorld('wtApi', api);
