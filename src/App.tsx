import React, { useCallback, useEffect, useState } from 'react';
import { Bookmark, Download, Globe, Layers, Plane, Settings, SlidersHorizontal } from 'lucide-react';
import type {
  ConfigStatus,
  DetectedDownload,
  DownloadProgress,
  KillMessagesState,
  ModInventory,
  ModProfile,
  SkinEntry,
  SoundPackEntry,
  UnusedSkinFile,
  UpdateState,
  WtValidation,
} from '../electron/core/types.ts';
import { WtLiveTab } from './components/WtLiveTab.tsx';
import { SkinsTab } from './components/SkinsTab.tsx';
import { ModsTab } from './components/ModsTab.tsx';
import { ProfilesTab } from './components/ProfilesTab.tsx';
import { SettingsTab } from './components/SettingsTab.tsx';
import { DownloadToast } from './components/DownloadToast.tsx';
import { applyTheme, loadSavedTheme, THEMES, type ThemeId } from './themes.ts';
import { loadSavedLang, saveLang, t, type Lang, type TranslationKey } from './i18n.ts';
import { formatBytes } from './utils/format.ts';

type TabId = 'live' | 'skins' | 'mods' | 'profiles' | 'settings';

const NAV_ITEMS: { id: TabId; labelKey: TranslationKey; icon: React.ReactNode }[] = [
  { id: 'live', labelKey: 'nav_live', icon: <Globe className="w-4 h-4" /> },
  { id: 'skins', labelKey: 'nav_skins', icon: <Layers className="w-4 h-4" /> },
  { id: 'mods', labelKey: 'nav_mods', icon: <SlidersHorizontal className="w-4 h-4" /> },
  { id: 'profiles', labelKey: 'nav_profiles', icon: <Bookmark className="w-4 h-4" /> },
  { id: 'settings', labelKey: 'nav_settings', icon: <Settings className="w-4 h-4" /> },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('skins');
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme());
  const [lang, setLang] = useState<Lang>(() => loadSavedLang());
  const [skins, setSkins] = useState<SkinEntry[]>([]);
  const [unusedFiles, setUnusedFiles] = useState<UnusedSkinFile[]>([]);
  const [soundPacks, setSoundPacks] = useState<SoundPackEntry[]>([]);
  const [profiles, setProfiles] = useState<ModProfile[]>([]);
  const [killMessages, setKillMessages] = useState<KillMessagesState | null>(null);
  const [wtRunning, setWtRunning] = useState(false);
  const [watchDownloads, setWatchDownloads] = useState(true);
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [inventory, setInventory] = useState<ModInventory>({
    sounds: [],
    sights: [],
    missions: [],
    hangars: [],
  });
  const [config, setConfig] = useState<ConfigStatus | null>(null);
  const [validation, setValidation] = useState<WtValidation | null>(null);
  const [downloads, setDownloads] = useState<DownloadProgress[]>([]);
  const [detectedDownloads, setDetectedDownloads] = useState<DetectedDownload[]>([]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const handleChangeLang = (next: Lang) => {
    setLang(next);
    saveLang(next);
  };

  const activeNavIndex = NAV_ITEMS.findIndex((i) => i.id === activeTab);
  const activeThemeIndex = THEMES.findIndex((tDef) => tDef.id === theme);
  const activeThemeDef = THEMES[activeThemeIndex] || THEMES[0];

  const pushToast = useCallback((toast: DownloadProgress) => {
    setDownloads((prev) => {
      const idx = prev.findIndex((x) => x.id === toast.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = toast;
        return next;
      }
      return [toast, ...prev].slice(0, 5);
    });
  }, []);

  const refreshAll = useCallback(async () => {
    const results = await Promise.allSettled([
      window.wtApi.validateWtPath(),
      window.wtApi.listSkins(),
      window.wtApi.scanUnusedSkinFiles(),
      window.wtApi.scanOtherMods(),
      window.wtApi.getConfig(),
      window.wtApi.listSoundPacks(),
      window.wtApi.listProfiles(),
      window.wtApi.getSettings(),
      window.wtApi.getUpdateStatus(),
      window.wtApi.readKillMessages(),
      window.wtApi.isWtRunning(),
    ]);

    const [val, s, unused, inv, cfg, packs, profs, settings, upd, km, running] = results;

    if (val.status === 'fulfilled') setValidation(val.value);
    if (s.status === 'fulfilled') setSkins(s.value);
    if (unused.status === 'fulfilled') setUnusedFiles(unused.value);
    if (inv.status === 'fulfilled') setInventory(inv.value);
    if (cfg.status === 'fulfilled') setConfig(cfg.value);
    if (packs.status === 'fulfilled') setSoundPacks(packs.value);
    if (profs.status === 'fulfilled') setProfiles(profs.value);
    if (settings.status === 'fulfilled') {
      setWatchDownloads(settings.value.watchDownloads !== false);
      setAutoUpdate(settings.value.autoUpdate !== false);
      setMinimizeToTray(settings.value.minimizeToTray !== false);
    }
    if (upd.status === 'fulfilled' && upd.value) setUpdateState(upd.value);
    if (km.status === 'fulfilled') setKillMessages(km.value);
    if (running.status === 'fulfilled') setWtRunning(running.value);

    const firstRejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstRejected) {
      console.error('refreshAll partial failure:', firstRejected.reason);
      const msg =
        firstRejected.reason instanceof Error
          ? firstRejected.reason.message
          : String(firstRejected.reason);
      pushToast({
        id: `refresh-err-${Date.now()}`,
        filename: 'Частичная ошибка загрузки',
        receivedBytes: 0,
        totalBytes: 0,
        status: 'error',
        message: msg,
      });
    }
  }, [pushToast]);

  useEffect(() => {
    refreshAll();
    const offDownload = window.wtApi.onDownloadUpdate((payload) => pushToast(payload));
    const offInstall = window.wtApi.onInstallCompleted(() => refreshAll());
    const offExternal = window.wtApi.onExternalDownloadDetected((item) => {
      setDetectedDownloads((prev) => [item, ...prev].slice(0, 4));
    });
    const offUpdater = window.wtApi.onUpdaterStatus((state) => setUpdateState(state));
    const offRunning = window.wtApi.onWtRunningStatus((running) => setWtRunning(running));
    return () => {
      offDownload();
      offInstall();
      offExternal();
      offUpdater();
      offRunning();
    };
  }, [refreshAll, pushToast]);

  const handleInstallPaths = async (paths: string[]) => {
    const tempId = `local-${Date.now()}`;
    pushToast({
      id: tempId,
      filename:
        paths.length === 1
          ? paths[0].split(/[\\/]/).pop() || 'archive'
          : `${paths.length} архив(ов)`,
      receivedBytes: 1,
      totalBytes: 1,
      status: 'installing',
      message: 'Распаковка и установка…',
    });
    const results = await window.wtApi.installArchives(paths);
    const last = results[results.length - 1];
    pushToast({
      id: tempId,
      filename: last?.installedNames.join(', ') || 'Установка',
      receivedBytes: 1,
      totalBytes: 1,
      status: last?.ok ? 'done' : 'error',
      message: last?.message || 'Готово',
      installResult: last,
    });
    await refreshAll();
  };

  const handlePickArchives = async () => {
    const paths = await window.wtApi.pickArchives();
    if (paths.length > 0) {
      await handleInstallPaths(paths);
    }
  };

  const handleActionError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    pushToast({
      id: `err-${Date.now()}`,
      filename: 'Ошибка',
      receivedBytes: 0,
      totalBytes: 0,
      status: 'error',
      message: msg,
    });
  };

  return (
    <div
      className="flex h-screen w-screen overflow-hidden theme-transition"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Sidebar */}
      <aside
        className="w-60 shrink-0 flex flex-col border-r theme-transition relative"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Brand + RU/EN */}
        <div
          className="px-4 py-5 border-b flex items-center gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center relative shrink-0"
            style={{
              backgroundColor: 'var(--accent)',
              boxShadow: '0 8px 22px -6px var(--glow)',
            }}
          >
            <Plane className="w-[18px] h-[18px] -rotate-45" style={{ color: 'var(--accent-fg)' }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-extrabold tracking-tight leading-none">WT Mod Hub</p>
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            </div>
            <div className="flex items-center justify-between mt-1">
              <p className="text-[10px] font-mono tracking-wide" style={{ color: 'var(--text-muted)' }}>
                v{updateState?.currentVersion || '0.3.2'}
              </p>
              <button
                onClick={() => handleChangeLang(lang === 'ru' ? 'en' : 'ru')}
                className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border pressable"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
                title="Switch RU / EN"
              >
                {lang}
              </button>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3">
          <div className="relative space-y-1">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 h-10 rounded-xl border transition-transform duration-300"
              style={{
                transform: `translateY(${activeNavIndex * 44}px)`,
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-hover)',
                boxShadow: '0 6px 20px -10px var(--glow)',
              }}
            />

            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className="relative z-10 w-full h-10 flex items-center gap-2.5 px-3 rounded-xl text-xs font-semibold pressable"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {item.icon}
                  </span>
                  <span className="flex-1 text-left">{t(lang, item.labelKey)}</span>
                  {item.id === 'skins' && skins.length > 0 && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums border"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderColor: 'var(--border-subtle)',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {skins.length}
                    </span>
                  )}
                  {item.id === 'profiles' && profiles.length > 0 && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums border"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderColor: 'var(--border-subtle)',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {profiles.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Update Ready Pill */}
        {(updateState?.status === 'ready' || updateState?.status === 'downloading') && (
          <div className="px-3 pb-2.5">
            <button
              onClick={() => {
                if (updateState.status === 'ready') {
                  window.wtApi.installUpdate();
                } else {
                  setActiveTab('settings');
                }
              }}
              className="w-full p-2.5 rounded-xl border text-left flex items-center gap-2 pressable"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-hover)',
              }}
            >
              <Download className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold truncate">
                  {updateState.status === 'ready'
                    ? `Обновить до v${updateState.latestVersion}`
                    : `Загрузка v${updateState.latestVersion} (${updateState.progress || 0}%)`}
                </p>
              </div>
            </button>
          </div>
        )}

        {/* Sliding-Ring Theme Picker */}
        <div className="px-3 pb-2.5">
          <div
            className="p-3 rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: 'var(--text-muted)' }}>
                {t(lang, 'theme')}
              </span>
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                {activeThemeDef.subtitle}
              </span>
            </div>

            <div className="relative flex items-center justify-between px-1">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 w-8 h-8 rounded-full transition-transform duration-300"
                style={{
                  left: '4px',
                  transform: `translate(${activeThemeIndex * 54}px, -50%)`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  border: `2px solid ${activeThemeDef.swatch}`,
                  boxShadow: `0 0 12px ${activeThemeDef.swatch}55`,
                }}
              />
              {THEMES.map((tDef) => {
                const isActive = tDef.id === theme;
                return (
                  <button
                    key={tDef.id}
                    type="button"
                    onClick={() => setTheme(tDef.id)}
                    aria-label={tDef.subtitle}
                    aria-pressed={isActive}
                    title={tDef.subtitle}
                    className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable"
                  >
                    <span
                      className="w-4 h-4 rounded-full block transition-transform duration-200"
                      style={{
                        backgroundColor: tDef.swatch,
                        transform: isActive ? 'scale(1.08)' : 'scale(0.88)',
                        opacity: isActive ? 1 : 0.72,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom WT status */}
        <div className="p-3 pt-0">
          <div
            className="p-2.5 rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: wtRunning ? 'rgba(245, 158, 11, 0.45)' : 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  wtRunning
                    ? 'bg-amber-400 animate-pulse'
                    : validation?.exists
                      ? 'bg-emerald-400'
                      : 'bg-rose-400'
                }`}
                style={
                  validation?.exists && !wtRunning
                    ? { boxShadow: '0 0 8px rgba(52, 211, 153, 0.65)' }
                    : undefined
                }
              />
              <span
                className="text-[11px] font-medium truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {wtRunning
                  ? t(lang, 'wt_running')
                  : validation?.exists
                    ? t(lang, 'wt_found')
                    : t(lang, 'wt_missing')}
              </span>
            </div>
            {validation?.wtPath && (
              <p
                className="text-[10px] font-mono truncate mt-1"
                style={{ color: 'var(--text-muted)' }}
                title={validation.wtPath}
              >
                {validation.wtPath}
              </p>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 h-full overflow-hidden bg-dot-grid">
        <WtLiveTab visible={activeTab === 'live'} />

        {activeTab === 'skins' && (
          <SkinsTab
            skins={skins}
            unusedFiles={unusedFiles}
            onRefresh={refreshAll}
            onToggle={async (folder, enable) => {
              try {
                const updated = await window.wtApi.toggleSkin(folder, enable);
                setSkins(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onBulkToggle={async (items, targetEnable) => {
              try {
                const updated = await window.wtApi.bulkToggleSkins(items, targetEnable);
                setSkins(updated);
                setUnusedFiles(await window.wtApi.scanUnusedSkinFiles());
              } catch (err) {
                handleActionError(err);
              }
            }}
            onBulkDelete={async (items) => {
              try {
                const updated = await window.wtApi.bulkDeleteSkins(items);
                setSkins(updated);
                setUnusedFiles(await window.wtApi.scanUnusedSkinFiles());
              } catch (err) {
                handleActionError(err);
              }
            }}
            onCleanUnused={async (paths) => {
              try {
                const res = await window.wtApi.cleanUnusedSkinFiles(paths);
                setSkins(res.skins);
                setUnusedFiles(res.unused);
                pushToast({
                  id: `clean-${Date.now()}`,
                  filename: 'Очистка завершена',
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: `Удалено ${res.result.removedCount} лишних файл. Освобождено ${formatBytes(res.result.freedBytes)}!`,
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onRename={async (oldName, newName, enabled) => {
              try {
                const updated = await window.wtApi.renameSkin(oldName, newName, enabled);
                setSkins(updated);
                setUnusedFiles(await window.wtApi.scanUnusedSkinFiles());
              } catch (err) {
                handleActionError(err);
              }
            }}
            onDelete={async (folder, enabled) => {
              try {
                const updated = await window.wtApi.deleteSkin(folder, enabled);
                setSkins(updated);
                setUnusedFiles(await window.wtApi.scanUnusedSkinFiles());
              } catch (err) {
                handleActionError(err);
              }
            }}
            onChangeCover={async (folder) => {
              try {
                const picked = await window.wtApi.pickImage();
                if (!picked) return;
                const updated = await window.wtApi.setSkinThumbnail(folder, picked);
                setSkins(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onOptimizeTga={async (folder, enabled) => {
              const id = `tga-${Date.now()}`;
              pushToast({
                id,
                filename: folder,
                receivedBytes: 1,
                totalBytes: 1,
                status: 'installing',
                message: 'Конвертация TGA → DDS (DXT5 с мипмапами)…',
              });
              try {
                const res = await window.wtApi.optimizeSkinTga(folder, enabled);
                setSkins(res.skins);
                setUnusedFiles(await window.wtApi.scanUnusedSkinFiles());
                pushToast({
                  id,
                  filename: folder,
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: `Сжато ${res.result.convertedCount} файл. Экономия: ${formatBytes(res.result.savedBytes)}!`,
                });
              } catch (err) {
                pushToast({
                  id,
                  filename: folder,
                  receivedBytes: 0,
                  totalBytes: 0,
                  status: 'error',
                  message: err instanceof Error ? err.message : String(err),
                });
              }
            }}
            onOptimizeAllTga={async () => {
              const id = `tga-all-${Date.now()}`;
              pushToast({
                id,
                filename: 'Массовое сжатие TGA → DDS',
                receivedBytes: 1,
                totalBytes: 1,
                status: 'installing',
                message: 'Обработка всех скинов с .tga текстурами…',
              });
              try {
                const res = await window.wtApi.optimizeAllTga();
                setSkins(res.skins);
                setUnusedFiles(await window.wtApi.scanUnusedSkinFiles());
                const totalSaved = res.results.reduce((acc, r) => acc + r.savedBytes, 0);
                const totalFiles = res.results.reduce((acc, r) => acc + r.convertedCount, 0);
                pushToast({
                  id,
                  filename: 'Сжатие завершено',
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: `Сжато ${totalFiles} файл. Сэкономлено ${formatBytes(totalSaved)}!`,
                });
              } catch (err) {
                pushToast({
                  id,
                  filename: 'Ошибка сжатия',
                  receivedBytes: 0,
                  totalBytes: 0,
                  status: 'error',
                  message: err instanceof Error ? err.message : String(err),
                });
              }
            }}
            onCloneBlk={async (folder, enabled, sourceBlk, targetId) => {
              try {
                const res = await window.wtApi.cloneSkinBlk(folder, enabled, sourceBlk, targetId);
                setSkins(res.skins);
                pushToast({
                  id: `blk-${Date.now()}`,
                  filename: res.createdBlk,
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: `Создан ${res.createdBlk} в папке «${folder}»!`,
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onInstallPaths={handleInstallPaths}
            onPickArchives={handlePickArchives}
          />
        )}

        {activeTab === 'mods' && (
          <ModsTab
            config={config}
            inventory={inventory}
            soundPacks={soundPacks}
            killMessages={killMessages}
            wtRunning={wtRunning}
            onRefresh={refreshAll}
            onToggleSoundMod={async (enabled) => {
              try {
                const updated = await window.wtApi.setSoundMod(enabled);
                setConfig(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onToggleTestLocalization={async (enabled) => {
              try {
                const updated = await window.wtApi.setTestLocalization(enabled);
                setConfig(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onSaveKillMessages={async (updates) => {
              try {
                const updated = await window.wtApi.saveKillMessages(updates);
                setKillMessages(updated);
                pushToast({
                  id: `km-${Date.now()}`,
                  filename: 'lang/menu.csv',
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: 'Надписи убийств сохранены!',
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onRestoreKillMessages={async () => {
              try {
                const updated = await window.wtApi.restoreKillMessages();
                setKillMessages(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onToggleSoundPack={async (packId, enabled) => {
              try {
                const updated = await window.wtApi.toggleSoundPack(packId, enabled);
                setSoundPacks(updated);
                setInventory(await window.wtApi.scanOtherMods());
              } catch (err) {
                handleActionError(err);
              }
            }}
            onDeleteSoundPack={async (packId) => {
              try {
                const updated = await window.wtApi.deleteSoundPack(packId);
                setSoundPacks(updated);
                setInventory(await window.wtApi.scanOtherMods());
              } catch (err) {
                handleActionError(err);
              }
            }}
            onSetHangar={async (relPath) => {
              try {
                const updated = await window.wtApi.setHangar(relPath);
                setConfig(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onBackupConfig={async () => {
              try {
                const updated = await window.wtApi.backupConfig();
                setConfig(updated);
                pushToast({
                  id: `bak-${Date.now()}`,
                  filename: 'config.blk.wtmodhub.bak',
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: 'Резервная копия config.blk сохранена.',
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onRestoreConfig={async () => {
              try {
                const updated = await window.wtApi.restoreConfig();
                setConfig(updated);
                pushToast({
                  id: `res-${Date.now()}`,
                  filename: 'config.blk',
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: 'config.blk восстановлен из бэкапа.',
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onDeleteFile={async (fullPath) => {
              try {
                const updated = await window.wtApi.deleteModFile(fullPath);
                setInventory(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
            onPickArchives={handlePickArchives}
          />
        )}

        {activeTab === 'profiles' && (
          <ProfilesTab
            profiles={profiles}
            currentEnabledSkinsCount={skins.filter((s) => s.enabled).length}
            currentEnabledPacksCount={soundPacks.filter((p) => p.enabled).length}
            currentHangar={config?.hangarBlk || null}
            onSaveProfile={async (name, desc) => {
              try {
                const updated = await window.wtApi.saveProfile(name, desc);
                setProfiles(updated);
                pushToast({
                  id: `prof-${Date.now()}`,
                  filename: name,
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: 'Профиль сохранён!',
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onApplyProfile={async (id, name) => {
              try {
                await window.wtApi.applyProfile(id);
                await refreshAll();
                pushToast({
                  id: `prof-apply-${Date.now()}`,
                  filename: name,
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: `Профиль «${name}» применён!`,
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onApplyVanilla={async () => {
              try {
                await window.wtApi.applyVanillaClean();
                await refreshAll();
                pushToast({
                  id: `prof-van-${Date.now()}`,
                  filename: 'Чистая игра',
                  receivedBytes: 1,
                  totalBytes: 1,
                  status: 'done',
                  message: 'Все моды временно отключены.',
                });
              } catch (err) {
                handleActionError(err);
              }
            }}
            onDeleteProfile={async (id) => {
              try {
                const updated = await window.wtApi.deleteProfile(id);
                setProfiles(updated);
              } catch (err) {
                handleActionError(err);
              }
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            validation={validation}
            watchDownloads={watchDownloads}
            autoUpdate={autoUpdate}
            minimizeToTray={minimizeToTray}
            lang={lang}
            updateState={updateState}
            onToggleWatchDownloads={async (enabled) => {
              const next = await window.wtApi.setWatchDownloads(enabled);
              setWatchDownloads(next.watchDownloads !== false);
            }}
            onToggleAutoUpdate={async (enabled) => {
              const next = await window.wtApi.setAutoUpdate(enabled);
              setAutoUpdate(next.autoUpdate !== false);
            }}
            onToggleMinimizeToTray={async (enabled) => {
              const next = await window.wtApi.setMinimizeToTray(enabled);
              setMinimizeToTray(next.minimizeToTray !== false);
            }}
            onChangeLang={handleChangeLang}
            onCheckUpdates={async () => {
              const next = await window.wtApi.checkForUpdates();
              if (next) setUpdateState(next);
            }}
            onInstallUpdate={async () => {
              await window.wtApi.installUpdate();
            }}
            onPickFolder={async () => {
              const picked = await window.wtApi.pickFolder();
              if (picked) {
                const val = await window.wtApi.setWtPath(picked);
                setValidation(val);
                await refreshAll();
              }
            }}
            onAutoDetect={async () => {
              const val = await window.wtApi.detectWtPath();
              setValidation(val);
              await refreshAll();
            }}
          />
        )}
      </main>

      <DownloadToast
        items={downloads}
        detected={detectedDownloads}
        onDismiss={(id) => setDownloads((prev) => prev.filter((x) => x.id !== id))}
        onDismissDetected={(id) => setDetectedDownloads((prev) => prev.filter((x) => x.id !== id))}
        onInstallDetected={async (ext) => {
          setDetectedDownloads((prev) => prev.filter((x) => x.id !== ext.id));
          await handleInstallPaths([ext.filePath]);
        }}
        onGoToSkins={() => setActiveTab('skins')}
      />
    </div>
  );
}
