export type ModType = 'skin' | 'sight' | 'sound' | 'hangar' | 'mission' | 'unknown';

export interface BlkTexturePair {
  from: string;
  to: string;
}

export interface ParsedSkinBlk {
  fileName: string;
  vehicleId: string;
  textures: BlkTexturePair[];
}

export interface SkinMetadata {
  title?: string;
  sourceUrl?: string;
  thumbnailPath?: string;
  installedAt?: string;
  tags?: string[];
}

export type MetadataStore = Record<string, SkinMetadata>;

export interface SkinEntry {
  folderName: string;
  displayName: string;
  folderPath: string;
  enabled: boolean;
  vehicleIds: string[];
  blkFiles: string[];
  textureFiles: string[];
  hasHeavyTga: boolean;
  sizeBytes: number;
  thumbnailDataUrl: string | null;
  sourceUrl: string | null;
  installedAt: string | null;
  tags: string[];
}

export interface OtherModFile {
  name: string;
  relativePath: string;
  fullPath: string;
  sizeBytes: number;
  category: 'sound' | 'sight' | 'mission' | 'hangar';
  vehicleHint?: string;
}

export interface ModInventory {
  sounds: OtherModFile[];
  sights: OtherModFile[];
  missions: OtherModFile[];
  hangars: OtherModFile[];
}

export interface ConfigStatus {
  exists: boolean;
  soundModEnabled: boolean;
  testLocalization: boolean;
  hangarBlk: string | null;
  hasBackup: boolean;
  configPath: string;
  backupPath: string;
}

export interface WtValidation {
  wtPath: string;
  exists: boolean;
  hasUserSkins: boolean;
  hasUserSights: boolean;
  hasUserMissions: boolean;
  hasSoundMod: boolean;
  hasConfigBlk: boolean;
  sevenZipPath: string | null;
}

export interface AppSettings {
  wtPath: string;
  watchDownloads?: boolean;
  autoUpdate?: boolean;
  minimizeToTray?: boolean;
}

export interface UnusedSkinFile {
  folderName: string;
  enabled: boolean;
  fileName: string;
  fullPath: string;
  sizeBytes: number;
}

export interface CleanUnusedResult {
  removedCount: number;
  freedBytes: number;
}

export interface KillMessageEntry {
  key: string;
  labelRu: string;
  labelEn: string;
  ru: string;
  en: string;
}

export interface KillMessagesState {
  langExists: boolean;
  csvPath: string;
  hasBackup: boolean;
  entries: KillMessageEntry[];
}

export interface SightLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thousandth: boolean;
}

export interface SightCircle {
  x: number;
  y: number;
  diameter: number;
  size: number;
  thousandth: boolean;
}

export interface SightText {
  text: string;
  x: number;
  y: number;
  size: number;
}

export interface SightDistance {
  dist: number;
  label?: number;
}

export interface ParsedSightData {
  fileName: string;
  crosshairHorVertSize: [number, number];
  crosshairColor: [number, number, number, number];
  crosshairLightColor: [number, number, number, number];
  lines: SightLine[];
  circles: SightCircle[];
  texts: SightText[];
  distances: SightDistance[];
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'up-to-date' | 'downloading' | 'ready' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseUrl?: string;
  releaseNotes?: string;
  progress?: number;
  receivedBytes?: number;
  totalBytes?: number;
  downloadedPath?: string;
  message?: string;
}

export interface OptimizeTgaResult {
  folderName: string;
  convertedCount: number;
  originalBytes: number;
  newBytes: number;
  savedBytes: number;
  convertedFiles: string[];
}

export interface SoundPackConflict {
  packId: string;
  packName: string;
  files: string[];
}

export interface SoundPackEntry {
  id: string;
  name: string;
  enabled: boolean;
  bankFiles: string[];
  sizeBytes: number;
  installedAt: string;
  conflictsWith: SoundPackConflict[];
}

export interface ModProfile {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  enabledSkins: string[];
  enabledSoundPacks: string[];
  soundModEnabled: boolean;
  hangarBlk: string | null;
}

export interface DetectedDownload {
  id: string;
  filePath: string;
  filename: string;
  sizeBytes: number;
}

export interface WtLivePageContext {
  title?: string;
  imageUrl?: string;
  pageUrl?: string;
}

export interface InstallResult {
  ok: boolean;
  modType: ModType;
  installedNames: string[];
  targetDir: string;
  vehicleIds: string[];
  message: string;
  error?: string;
}

export interface DownloadProgress {
  id: string;
  filename: string;
  receivedBytes: number;
  totalBytes: number;
  status: 'downloading' | 'installing' | 'done' | 'error';
  message?: string;
  installResult?: InstallResult;
}
