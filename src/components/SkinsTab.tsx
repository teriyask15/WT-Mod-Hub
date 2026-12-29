import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Power,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import type { SkinEntry, UnusedSkinFile } from '../../electron/core/types.ts';
import { formatBytes } from '../utils/format.ts';
import { findSisterVehicles } from '../data/vehicleFamilies.ts';

interface SkinsTabProps {
  skins: SkinEntry[];
  unusedFiles: UnusedSkinFile[];
  onRefresh: () => void;
  onToggle: (folderName: string, enable: boolean) => Promise<void>;
  onBulkToggle: (
    items: { folderName: string; enabled: boolean }[],
    targetEnable: boolean,
  ) => Promise<void>;
  onBulkDelete: (items: { folderName: string; enabled: boolean }[]) => Promise<void>;
  onCleanUnused: (paths: string[]) => Promise<void>;
  onRename: (oldName: string, newName: string, enabled: boolean) => Promise<void>;
  onDelete: (folderName: string, enabled: boolean) => Promise<void>;
  onChangeCover: (folderName: string) => Promise<void>;
  onOptimizeTga: (folderName: string, enabled: boolean) => Promise<void>;
  onOptimizeAllTga: () => Promise<void>;
  onCloneBlk: (
    folderName: string,
    enabled: boolean,
    sourceBlkName: string,
    targetVehicleId: string,
  ) => Promise<void>;
  onInstallPaths: (paths: string[]) => Promise<void>;
  onPickArchives: () => Promise<void>;
}

const STATUS_TABS = [
  { val: 'all' as const, label: 'Все' },
  { val: 'enabled' as const, label: 'Вкл' },
  { val: 'disabled' as const, label: 'Выкл' },
];

export const SkinsTab: React.FC<SkinsTabProps> = ({
  skins,
  unusedFiles,
  onRefresh,
  onToggle,
  onBulkToggle,
  onBulkDelete,
  onCleanUnused,
  onRename,
  onDelete,
  onChangeCover,
  onOptimizeTga,
  onOptimizeAllTga,
  onCloneBlk,
  onInstallPaths,
  onPickArchives,
}) => {
  const [search, setSearch] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [featuredIndex, setFeaturedIndex] = useState(0);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [showUnusedModal, setShowUnusedModal] = useState(false);

  const [renamingSkin, setRenamingSkin] = useState<SkinEntry | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [cloningSkin, setCloningSkin] = useState<SkinEntry | null>(null);
  const [cloneSourceBlk, setCloneSourceBlk] = useState('');
  const [cloneTargetId, setCloneTargetId] = useState('');

  const vehicleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of skins) {
      for (const v of s.vehicleIds) set.add(v);
    }
    return Array.from(set).sort();
  }, [skins]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skins.filter((s) => {
      if (statusFilter === 'enabled' && !s.enabled) return false;
      if (statusFilter === 'disabled' && s.enabled) return false;
      if (vehicleFilter !== 'all' && !s.vehicleIds.includes(vehicleFilter)) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.folderName.toLowerCase().includes(q) ||
        s.vehicleIds.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [skins, search, vehicleFilter, statusFilter]);

  const stats = useMemo(() => {
    const enabledCount = skins.filter((s) => s.enabled).length;
    const totalSize = skins.reduce((acc, s) => acc + s.sizeBytes, 0);
    const tgaCount = skins.filter((s) => s.hasHeavyTga).length;
    return { total: skins.length, enabledCount, totalSize, tgaCount };
  }, [skins]);

  const featuredSkin =
    filtered.length > 0 ? filtered[featuredIndex % filtered.length] : null;
  const activeStatusIdx = STATUS_TABS.findIndex((t) => t.val === statusFilter);
  const unusedTotalBytes = useMemo(
    () => unusedFiles.reduce((acc, f) => acc + f.sizeBytes, 0),
    [unusedFiles],
  );
  const skinKey = (s: SkinEntry) => `${s.enabled ? 'on' : 'off'}:${s.folderName}`;
  const toggleSelect = (s: SkinEntry) => {
    const k = skinKey(s);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };
  const selectedSkins = useMemo(
    () => skins.filter((s) => selectedKeys.has(skinKey(s))),
    [skins, selectedKeys],
  );
  const sisterInfo = useMemo(
    () => findSisterVehicles(cloneSourceBlk.replace(/\.blk$/i, '')),
    [cloneSourceBlk],
  );

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty('--mx', `${x}px`);
    e.currentTarget.style.setProperty('--my', `${y}px`);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    const paths = files
      .map((f) => window.wtApi.getPathForFile(f))
      .filter((p) => Boolean(p) && /\.(zip|rar|7z|bank)$/i.test(p));
    if (paths.length > 0) {
      await onInstallPaths(paths);
    }
  };

  return (
    <div
      className="flex flex-col h-full relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Cosmos Floating Drag & Drop Status Pill (open-ui ref 1827049989) */}
      {isDragging && (
        <>
          <div
            className="absolute inset-3 z-40 rounded-3xl border-2 border-dashed pointer-events-none transition"
            style={{
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
              backdropFilter: 'blur(4px)',
            }}
          />
          <div
            className="absolute top-6 left-1/2 z-50 px-5 py-2.5 rounded-full border shadow-2xl flex items-center gap-2.5 pointer-events-none animate-pill-drop"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--accent)',
              boxShadow: '0 16px 40px -12px rgba(0,0,0,0.8), 0 0 0 1px var(--glow)',
            }}
          >
            <Upload className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <span className="text-xs font-semibold">
              Отпусти .zip / .rar / .7z / .bank — установится автоматически
            </span>
          </div>
        </>
      )}

      {/* Header & Controls */}
      <div
        className="shrink-0 px-6 py-4 border-b space-y-3 theme-transition"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Мои скины</h1>
            <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              Всего: <b style={{ color: 'var(--text-primary)' }}>{stats.total}</b> · Включено:{' '}
              <b className="text-emerald-400">{stats.enabledCount}</b> · Размер:{' '}
              <b style={{ color: 'var(--text-primary)' }}>{formatBytes(stats.totalSize)}</b>
              {stats.tgaCount > 0 && (
                <>
                  {' '}
                  · Тяжёлых TGA: <b className="text-amber-400">{stats.tgaCount}</b>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {unusedFiles.length > 0 && (
              <button
                onClick={() => setShowUnusedModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold pressable bg-sky-500/15 border-sky-500/35 text-sky-300 hover:bg-sky-500/25"
                title="Удалить неиспользуемые .tga/.dds, на которые не ссылается ни один .blk"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Мусор ({formatBytes(unusedTotalBytes)})
              </button>
            )}
            <button
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedKeys(new Set());
              }}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium pressable ${
                selectMode ? 'border-white/30 bg-white/10 text-white' : ''
              }`}
              style={
                !selectMode
                  ? {
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
                  : undefined
              }
            >
              <CheckSquare className="w-3.5 h-3.5" />
              {selectMode ? 'Готово' : 'Выбрать'}
            </button>
            {stats.tgaCount > 0 && (
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      `Сжать все .tga текстуры (${stats.tgaCount} скин.) в формат DDS (DXT5 с мипмапами) и обновить .blk?\nИсходные .tga будут удалены после успешной конвертации.`,
                    )
                  ) {
                    onOptimizeAllTga();
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold pressable bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25"
                title="Сжать тяжёлые .tga в компактные .dds (BC3/DXT5)"
              >
                <Zap className="w-3.5 h-3.5" />
                Сжать TGA ({stats.tgaCount})
              </button>
            )}
            <button
              onClick={onPickArchives}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl font-semibold text-xs pressable shadow-lg"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
                boxShadow: '0 8px 20px -8px var(--glow)',
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              Установить архив
            </button>
            <button
              onClick={() => window.wtApi.openWtSubdir('UserSkins')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium pressable"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <FolderOpen className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
              UserSkins
            </button>
            <button
              onClick={onRefresh}
              className="p-2 rounded-xl border pressable"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Обновить список"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-2 border rounded-xl px-3 py-1.5 flex-1 min-w-[220px] theme-transition"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setFeaturedIndex(0);
              }}
              placeholder="Поиск по названию или ID техники…"
              className="bg-transparent text-xs outline-none flex-1 placeholder:text-zinc-500"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <select
            value={vehicleFilter}
            onChange={(e) => {
              setVehicleFilter(e.target.value);
              setFeaturedIndex(0);
            }}
            className="border rounded-xl px-3 py-1.5 text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Вся техника</option>
            {vehicleOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          {/* Sliding segmented filter */}
          <div
            className="relative grid grid-cols-3 p-1 rounded-xl border w-[176px]"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-3px)] rounded-lg transition-transform duration-200"
              style={{
                transform: `translateX(${activeStatusIdx * 100}%)`,
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                backgroundColor: 'var(--bg-card-hover)',
                border: '1px solid var(--border-subtle)',
              }}
            />
            {STATUS_TABS.map((t) => (
              <button
                key={t.val}
                onClick={() => {
                  setStatusFilter(t.val);
                  setFeaturedIndex(0);
                }}
                className="relative z-10 py-1 text-[11px] font-semibold pressable"
                style={{
                  color: statusFilter === t.val ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Apple Games Featured Hero Strip (open-ui ref 1529425763) */}
        {featuredSkin && (
          <div
            className="relative rounded-3xl border overflow-hidden min-h-[168px] flex items-center sheen-surface"
            onMouseMove={handleCardMouseMove}
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {/* Dynamic ambient blurred backdrop */}
            {featuredSkin.thumbnailDataUrl && (
              <img
                key={featuredSkin.folderName}
                src={featuredSkin.thumbnailDataUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-35 pointer-events-none transition-opacity duration-500"
              />
            )}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, rgba(10,10,14,0.88) 0%, rgba(10,10,14,0.58) 55%, rgba(10,10,14,0.32) 100%)',
              }}
            />

            <div className="relative z-10 flex flex-col md:flex-row items-center gap-5 w-full p-5">
              {/* Sharp preview */}
              <div
                className="w-56 h-32 rounded-2xl overflow-hidden shrink-0 border shadow-2xl"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  borderColor: 'rgba(255,255,255,0.14)',
                }}
              >
                {featuredSkin.thumbnailDataUrl ? (
                  <img
                    src={featuredSkin.thumbnailDataUrl}
                    alt={featuredSkin.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-500">
                    <ImageIcon className="w-8 h-8" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1.5">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    В фокусе
                  </span>
                  <span
                    className="text-[11px] font-mono tabular-nums"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {formatBytes(featuredSkin.sizeBytes)}
                  </span>
                </div>
                <h2 className="text-xl font-extrabold tracking-tight truncate">
                  {featuredSkin.displayName}
                </h2>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {featuredSkin.vehicleIds.slice(0, 4).map((vid) => (
                    <span
                      key={vid}
                      className="px-2 py-0.5 rounded-md text-[11px] font-mono border backdrop-blur-md"
                      style={{
                        backgroundColor: 'rgba(0,0,0,0.4)',
                        borderColor: 'rgba(255,255,255,0.12)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {vid}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-3.5">
                  <button
                    onClick={() => onToggle(featuredSkin.folderName, !featuredSkin.enabled)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold pressable"
                    style={{
                      backgroundColor: featuredSkin.enabled ? 'var(--accent)' : 'rgba(255,255,255,0.12)',
                      color: featuredSkin.enabled ? 'var(--accent-fg)' : '#fff',
                    }}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {featuredSkin.enabled ? 'Отключить' : 'Включить'}
                  </button>
                  <button
                    onClick={() => onChangeCover(featuredSkin.folderName)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border backdrop-blur-md pressable"
                    style={{
                      backgroundColor: 'rgba(0,0,0,0.45)',
                      borderColor: 'rgba(255,255,255,0.14)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Обложка
                  </button>
                  <button
                    onClick={() => window.wtApi.openPath(featuredSkin.folderPath)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border backdrop-blur-md pressable"
                    style={{
                      backgroundColor: 'rgba(0,0,0,0.45)',
                      borderColor: 'rgba(255,255,255,0.14)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Папка
                  </button>
                </div>
              </div>

              {filtered.length > 1 && (
                <div className="flex flex-col items-end gap-2 self-stretch justify-between shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() =>
                        setFeaturedIndex((i) => (i - 1 + filtered.length) % filtered.length)
                      }
                      className="p-2 rounded-full border backdrop-blur-md pressable"
                      style={{
                        backgroundColor: 'rgba(0,0,0,0.45)',
                        borderColor: 'rgba(255,255,255,0.14)',
                      }}
                      title="Предыдущий скин"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setFeaturedIndex((i) => (i + 1) % filtered.length)}
                      className="p-2 rounded-full border backdrop-blur-md pressable"
                      style={{
                        backgroundColor: 'rgba(0,0,0,0.45)',
                        borderColor: 'rgba(255,255,255,0.14)',
                      }}
                      title="Следующий скин"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    {filtered.slice(0, 8).map((_, idx) => {
                      const active = idx === featuredIndex % filtered.length;
                      return (
                        <button
                          key={idx}
                          onClick={() => setFeaturedIndex(idx)}
                          className="h-1.5 rounded-full transition-all duration-300"
                          style={{
                            width: active ? '18px' : '6px',
                            backgroundColor: active ? 'var(--accent)' : 'rgba(255,255,255,0.28)',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Skins Grid */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <ImageIcon className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium">Скинов не найдено</p>
            <p className="text-xs mt-1 max-w-sm" style={{ color: 'var(--text-muted)' }}>
              Перетащи .zip/.rar/.7z прямо сюда или перейди во вкладку «Каталог WT Live» и нажми Download.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
            {filtered.map((skin, idx) => {
              const key = skinKey(skin);
              const isSelected = selectedKeys.has(key);
              return (
              <div
                key={key}
                onMouseMove={handleCardMouseMove}
                onClick={() => (selectMode ? toggleSelect(skin) : setFeaturedIndex(idx))}
                className={`group rounded-2xl overflow-hidden flex flex-col spring-card sheen-surface cursor-pointer ${
                  skin.enabled ? '' : 'opacity-65 hover:opacity-100'
                }`}
                style={
                  isSelected
                    ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px var(--accent)' }
                    : undefined
                }
              >
                {/* Thumbnail */}
                <div
                  className="relative h-44 flex items-center justify-center overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-inset)' }}
                >
                  {skin.thumbnailDataUrl ? (
                    <img
                      src={skin.thumbnailDataUrl}
                      alt={skin.displayName}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500 ease-out"
                    />
                  ) : (
                    <div
                      className="flex flex-col items-center px-4 text-center"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ImageIcon className="w-8 h-8 mb-1.5 opacity-60" />
                      <span className="text-[11px] font-mono truncate max-w-full">
                        {skin.vehicleIds[0] || skin.folderName}
                      </span>
                    </div>
                  )}

                  {/* Bottom gradient scrim */}
                  <div
                    className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
                    style={{
                      background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)',
                    }}
                  />

                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    {selectMode && (
                      <span
                        className="p-0.5 rounded-md bg-black/75 border border-white/20 text-white"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Square className="w-4 h-4 text-zinc-400" />
                        )}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-md border ${
                        skin.enabled
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                          : 'bg-black/65 text-zinc-400 border-white/10'
                      }`}
                    >
                      {skin.enabled ? 'Включён' : 'Отключён'}
                    </span>
                    {skin.hasHeavyTga && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/35 backdrop-blur-md flex items-center gap-0.5"
                        title="В папке есть .tga текстуры (тяжёлый формат)"
                      >
                        <AlertTriangle className="w-2.5 h-2.5" />
                        TGA
                      </span>
                    )}
                  </div>

                  <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md text-[10px] font-mono tabular-nums bg-black/70 text-zinc-100 backdrop-blur-sm border border-white/10">
                    {formatBytes(skin.sizeBytes)}
                  </span>
                </div>

                {/* Body */}
                <div className="p-3.5 flex-1 flex flex-col gap-2">
                  <div>
                    <h3
                      className="text-sm font-semibold truncate tracking-tight"
                      style={{ color: 'var(--text-primary)' }}
                      title={skin.displayName}
                    >
                      {skin.displayName}
                    </h3>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {skin.vehicleIds.slice(0, 3).map((vid) => (
                        <span
                          key={vid}
                          className="px-1.5 py-0.5 rounded text-[10px] font-mono border"
                          style={{
                            backgroundColor: 'var(--bg-inset)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {vid}
                        </span>
                      ))}
                      {skin.vehicleIds.length > 3 && (
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] font-mono"
                          style={{
                            backgroundColor: 'var(--bg-inset)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          +{skin.vehicleIds.length - 3}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    className="mt-auto pt-2.5 border-t flex items-center justify-between gap-1"
                    style={{ borderColor: 'var(--border-subtle)' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => onToggle(skin.folderName, !skin.enabled)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold pressable ${
                        skin.enabled
                          ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                      }`}
                      title={skin.enabled ? 'Временно отключить (в _disabled)' : 'Вернуть в UserSkins'}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {skin.enabled ? 'Выкл' : 'Вкл'}
                    </button>

                    <div className="flex items-center gap-0.5">
                      {skin.hasHeavyTga && (
                        <button
                          onClick={() => {
                            if (
                              window.confirm(
                                `Сжать .tga текстуры скина «${skin.displayName}» в DDS (DXT5 с мипмапами) и обновить .blk?`,
                              )
                            ) {
                              onOptimizeTga(skin.folderName, skin.enabled);
                            }
                          }}
                          className="p-1.5 rounded-lg hover:bg-amber-500/20 text-amber-400 hover:text-amber-300 pressable"
                          title="Сжать TGA → DDS (DXT5)"
                        >
                          <Zap className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => onChangeCover(skin.folderName)}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-zinc-100 pressable"
                        title="Сменить обложку"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setRenamingSkin(skin);
                          setRenameValue(skin.folderName);
                        }}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-zinc-100 pressable"
                        title="Переименовать"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {skin.blkFiles.length > 0 && (
                        <button
                          onClick={() => {
                            setCloningSkin(skin);
                            setCloneSourceBlk(skin.blkFiles[0]);
                            setCloneTargetId('');
                          }}
                          className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-sky-300 pressable"
                          title="Клонировать .blk на похожую технику"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => window.wtApi.openPath(skin.folderPath)}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-zinc-100 pressable"
                        title="Открыть папку"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Удалить скин «${skin.displayName}» навсегда?`)) {
                            onDelete(skin.folderName, skin.enabled);
                          }
                        }}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 pressable"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectMode && selectedSkins.length > 0 && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-2xl border shadow-2xl flex items-center gap-3 backdrop-blur-md animate-pill-drop"
          style={{
            backgroundColor: 'rgba(18, 18, 22, 0.96)',
            borderColor: 'var(--border-hover)',
          }}
        >
          <span className="text-xs font-semibold tabular-nums">
            Выбрано: {selectedSkins.length}
          </span>
          <button
            onClick={async () => {
              await onBulkToggle(
                selectedSkins.map((s) => ({ folderName: s.folderName, enabled: s.enabled })),
                true,
              );
              setSelectedKeys(new Set());
            }}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-semibold pressable"
          >
            Вкл
          </button>
          <button
            onClick={async () => {
              await onBulkToggle(
                selectedSkins.map((s) => ({ folderName: s.folderName, enabled: s.enabled })),
                false,
              );
              setSelectedKeys(new Set());
            }}
            className="px-2.5 py-1 rounded-lg bg-white/10 text-zinc-200 text-xs font-semibold pressable"
          >
            Выкл
          </button>
          <button
            onClick={async () => {
              if (window.confirm(`Удалить выбранные скины (${selectedSkins.length}) навсегда?`)) {
                await onBulkDelete(
                  selectedSkins.map((s) => ({ folderName: s.folderName, enabled: s.enabled })),
                );
                setSelectedKeys(new Set());
                setSelectMode(false);
              }
            }}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold pressable"
          >
            Удалить
          </button>
          <button
            onClick={() => setSelectedKeys(new Set())}
            className="text-zinc-400 hover:text-white text-xs pressable"
          >
            Сбросить
          </button>
        </div>
      )}

      {/* Unused Files Cleaner Modal */}
      {showUnusedModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="border rounded-2xl w-full max-w-lg p-5 shadow-2xl animate-modal"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold">Неиспользуемые файлы в UserSkins</h3>
              <button
                onClick={() => setShowUnusedModal(false)}
                className="text-zinc-400 hover:text-zinc-100 pressable"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
              На эти `.tga` / `.dds` файлы не ссылается ни один `.blk` в их папке. Их удаление освободит{' '}
              <b>{formatBytes(unusedTotalBytes)}</b> без потери качества скинов.
            </p>
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {unusedFiles.map((f) => (
                <div
                  key={f.fullPath}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0">
                    <p className="font-mono truncate">{f.fileName}</p>
                    <p className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {f.folderName}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-sky-300 shrink-0">
                    {formatBytes(f.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setShowUnusedModal(false)}
                className="px-3 py-1.5 rounded-lg border text-xs pressable"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Отмена
              </button>
              <button
                onClick={async () => {
                  await onCleanUnused(unusedFiles.map((f) => f.fullPath));
                  setShowUnusedModal(false);
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs pressable"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Очистить ({formatBytes(unusedTotalBytes)})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renamingSkin && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="border rounded-2xl w-full max-w-md p-5 shadow-2xl animate-modal"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">Переименовать скин</h3>
              <button
                onClick={() => setRenamingSkin(null)}
                className="text-zinc-400 hover:text-zinc-100 pressable"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
              Это имя папки в UserSkins — именно оно отображается в выборе камуфляжа в игре.
            </p>
            <input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              autoFocus
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setRenamingSkin(null)}
                className="px-3 py-1.5 rounded-lg border text-xs pressable"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Отмена
              </button>
              <button
                onClick={async () => {
                  await onRename(renamingSkin.folderName, renameValue, renamingSkin.enabled);
                  setRenamingSkin(null);
                }}
                className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg font-semibold text-xs pressable"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Check className="w-3.5 h-3.5" />
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clone BLK Modal */}
      {cloningSkin && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="border rounded-2xl w-full max-w-md p-5 shadow-2xl animate-modal"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">Перенести .blk на похожую технику</h3>
              <button
                onClick={() => setCloningSkin(null)}
                className="text-zinc-400 hover:text-zinc-100 pressable"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
              Создаёт копию .blk с новым ID техники — удобно для сестринских машин (например,{' '}
              <code className="text-sky-300">ef_2000_block_10</code> →{' '}
              <code className="text-sky-300">ef_2000_aesa</code>).
            </p>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted)' }}>
                  Исходный .blk
                </label>
                <select
                  value={cloneSourceBlk}
                  onChange={(e) => setCloneSourceBlk(e.target.value)}
                  className="w-full border rounded-xl px-3 py-2 text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {cloningSkin.blkFiles.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted)' }}>
                  ID целевой техники (без .blk)
                </label>
                <input
                  value={cloneTargetId}
                  onChange={(e) => setCloneTargetId(e.target.value)}
                  placeholder="Например: ef_2000_aesa"
                  className="w-full border rounded-xl px-3 py-2 text-sm font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                  autoFocus
                />
                {sisterInfo.suggestions.length > 0 && (
                  <div className="mt-2.5">
                    <p className="text-[10px] mb-1.5" style={{ color: 'var(--text-muted)' }}>
                      Сестринские машины ({sisterInfo.familyName}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {sisterInfo.suggestions.map((sid) => (
                        <button
                          key={sid}
                          type="button"
                          onClick={() => setCloneTargetId(sid)}
                          className="px-2 py-0.5 rounded-md border font-mono text-[10px] pressable hover:border-sky-400/60 hover:text-sky-300"
                          style={{
                            backgroundColor: 'var(--bg-inset)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {sid}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setCloningSkin(null)}
                className="px-3 py-1.5 rounded-lg border text-xs pressable"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Отмена
              </button>
              <button
                disabled={!cloneTargetId.trim()}
                onClick={async () => {
                  await onCloneBlk(
                    cloningSkin.folderName,
                    cloningSkin.enabled,
                    cloneSourceBlk,
                    cloneTargetId.trim(),
                  );
                  setCloningSkin(null);
                }}
                className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg disabled:opacity-40 font-semibold text-xs pressable"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Copy className="w-3.5 h-3.5" />
                Создать .blk
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
