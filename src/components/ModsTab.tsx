import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Crosshair,
  Eye,
  FolderOpen,
  Map,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type {
  ConfigStatus,
  KillMessagesState,
  ModInventory,
  OtherModFile,
  ParsedSightData,
  SoundPackEntry,
} from '../../electron/core/types.ts';
import { formatBytes } from '../utils/format.ts';
import { SightPreviewModal } from './SightPreviewModal.tsx';

interface ModsTabProps {
  config: ConfigStatus | null;
  inventory: ModInventory;
  soundPacks: SoundPackEntry[];
  killMessages: KillMessagesState | null;
  wtRunning: boolean;
  onRefresh: () => void;
  onToggleSoundMod: (enabled: boolean) => Promise<void>;
  onToggleTestLocalization: (enabled: boolean) => Promise<void>;
  onSaveKillMessages: (updates: Record<string, { ru?: string; en?: string }>) => Promise<void>;
  onRestoreKillMessages: () => Promise<void>;
  onToggleSoundPack: (packId: string, enabled: boolean) => Promise<void>;
  onDeleteSoundPack: (packId: string) => Promise<void>;
  onSetHangar: (relPath: string | null) => Promise<void>;
  onBackupConfig: () => Promise<void>;
  onRestoreConfig: () => Promise<void>;
  onDeleteFile: (fullPath: string) => Promise<void>;
  onPickArchives: () => Promise<void>;
}

const KILL_PRESETS = [
  { label: 'В АНГАР', ru: 'В АНГАР!', en: 'BACK TO HANGAR!' },
  { label: 'ЛИКВИДИРОВАН', ru: 'ЛИКВИДИРОВАН', en: 'ELIMINATED' },
  { label: 'ПОТРАЧЕНО', ru: 'ПОТРАЧЕНО', en: 'WASTED' },
  { label: 'SPLASH', ru: 'СБИТ (SPLASH)', en: 'SPLASH ONE' },
];

const SectionCard: React.FC<{
  title: string;
  icon: React.ReactNode;
  subdir: string;
  files: OtherModFile[];
  emptyText: string;
  onDelete: (fullPath: string) => Promise<void>;
  onPreview?: (file: OtherModFile) => void;
}> = ({ title, icon, subdir, files, emptyText, onDelete, onPreview }) => (
  <div className="spring-card rounded-2xl p-4 flex flex-col">
    <div className="flex items-center justify-between mb-3">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="text-sm font-semibold">{title}</h3>
        <span
          className="text-[10px] px-2 py-0.5 rounded-full font-mono tabular-nums border"
          style={{
            backgroundColor: 'var(--bg-inset)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {files.length}
        </span>
      </div>
      <button
        onClick={() => window.wtApi.openWtSubdir(subdir)}
        className="flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] pressable"
        style={{
          backgroundColor: 'var(--bg-inset)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <FolderOpen className="w-3 h-3" />
        Открыть
      </button>
    </div>

    {files.length === 0 ? (
      <p className="text-xs py-5 text-center" style={{ color: 'var(--text-muted)' }}>
        {emptyText}
      </p>
    ) : (
      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
        {files.map((file) => (
          <div
            key={file.fullPath}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="min-w-0">
              <p className="text-xs font-medium truncate">{file.name}</p>
              {file.vehicleHint && (
                <p className="text-[10px] font-mono text-sky-400/80 truncate">{file.vehicleHint}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className="text-[10px] font-mono tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                {formatBytes(file.sizeBytes)}
              </span>
              {onPreview && (
                <button
                  onClick={() => onPreview(file)}
                  className="p-1 rounded hover:bg-sky-500/20 text-zinc-400 hover:text-sky-300 pressable"
                  title="Предпросмотр сетки прицела"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={() => {
                  if (window.confirm(`Удалить «${file.name}»?`)) {
                    onDelete(file.fullPath);
                  }
                }}
                className="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 pressable"
                title="Удалить файл"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

export const ModsTab: React.FC<ModsTabProps> = ({
  config,
  inventory,
  soundPacks,
  killMessages,
  wtRunning,
  onRefresh,
  onToggleSoundMod,
  onToggleTestLocalization,
  onSaveKillMessages,
  onRestoreKillMessages,
  onToggleSoundPack,
  onDeleteSoundPack,
  onSetHangar,
  onBackupConfig,
  onRestoreConfig,
  onDeleteFile,
  onPickArchives,
}) => {
  const [sightPreview, setSightPreview] = useState<ParsedSightData | null>(null);
  const [draftMsgs, setDraftMsgs] = useState<Record<string, { ru: string; en: string }>>({});

  useEffect(() => {
    if (!killMessages) return;
    const map: Record<string, { ru: string; en: string }> = {};
    for (const e of killMessages.entries) {
      map[e.key] = { ru: e.ru, en: e.en };
    }
    setDraftMsgs(map);
  }, [killMessages]);

  return (
    <div className="flex flex-col h-full">
      <div
        className="shrink-0 px-6 py-4 border-b flex items-center justify-between theme-transition"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <h1 className="text-lg font-bold tracking-tight">Моды и config.blk</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Озвучки, прицелы, ангары и миссии с безопасным бэкапом конфигурации
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onPickArchives}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl font-semibold text-xs pressable"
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
            onClick={onRefresh}
            className="p-2 rounded-xl border pressable"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title="Обновить"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {wtRunning && (
          <div className="flex items-center gap-3 p-3.5 rounded-2xl border bg-amber-500/15 border-amber-500/40 text-amber-200 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              <b>War Thunder сейчас запущен (aces.exe).</b> Закрой игру перед правкой{' '}
              <code className="font-mono">config.blk</code> — иначе клиент перезапишет изменения при выходе.
            </span>
          </div>
        )}

        {/* config.blk panel */}
        <div
          className="border rounded-2xl p-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">Настройки config.blk</h2>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Перед первым изменением автоматически создаётся копия{' '}
                  <code className="font-mono">config.blk.wtmodhub.bak</code>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onBackupConfig}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs pressable"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                Обновить бэкап
              </button>
              <button
                disabled={!config?.hasBackup}
                onClick={() => {
                  if (window.confirm('Восстановить config.blk из резервной копии?')) {
                    onRestoreConfig();
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border disabled:opacity-40 text-xs pressable"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Откатить
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className="flex items-center justify-between p-4 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div>
                <p className="text-sm font-semibold">Звуковые моды</p>
                <p className="text-xs mt-0.5 font-mono" style={{ color: 'var(--text-muted)' }}>
                  sound {'{'} enable_mod:b={config?.soundModEnabled ? 'yes' : 'no'} {'}'}
                </p>
              </div>
              <button
                disabled={!config?.exists}
                onClick={() => onToggleSoundMod(!config?.soundModEnabled)}
                className={`relative w-12 h-6 rounded-full pressable ${
                  config?.soundModEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                    config?.soundModEnabled ? 'left-[26px]' : 'left-0.5'
                  }`}
                  style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </button>
            </div>

            <div
              className="flex items-center justify-between gap-3 p-4 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">Активный ангар</p>
                <p className="text-xs mt-0.5 font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                  {config?.hangarBlk || 'Стандартный ангар War Thunder'}
                </p>
              </div>
              <select
                value={config?.hangarBlk || ''}
                onChange={(e) => onSetHangar(e.target.value || null)}
                className="border rounded-lg px-2.5 py-1.5 text-xs outline-none max-w-[180px]"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Стандартный</option>
                {inventory.hangars.map((h) => (
                  <option key={h.fullPath} value={h.relativePath}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Managed Sound Packs */}
        <div
          className="border rounded-2xl p-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-violet-400" />
              <h2 className="text-sm font-bold">Паки озвучек</h2>
              <span
                className="text-[10px] px-2 py-0.5 rounded-full font-mono tabular-nums border"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {soundPacks.length}
              </span>
            </div>
            <button
              onClick={() => window.wtApi.openWtSubdir('sound/mod')}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] pressable"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <FolderOpen className="w-3 h-3" />
              sound/mod
            </button>
          </div>

          {soundPacks.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
              Скачай озвучку во вкладке «Каталог WT Live» или перетащи архив — она появится здесь как отдельный пак с проверкой конфликтов.
            </p>
          ) : (
            <div className="space-y-2">
              {soundPacks.map((pack) => (
                <div
                  key={pack.id}
                  className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor:
                      pack.conflictsWith.length > 0
                        ? 'rgba(245, 158, 11, 0.5)'
                        : 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold truncate">{pack.name}</p>
                      <span
                        className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded border"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {pack.bankFiles.length} .bank · {formatBytes(pack.sizeBytes)}
                      </span>
                    </div>
                    {pack.conflictsWith.length > 0 && (
                      <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Конфликт с{' '}
                          {pack.conflictsWith
                            .map((c) => `«${c.packName}» (${c.files.join(', ')})`)
                            .join('; ')}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onToggleSoundPack(pack.id, !pack.enabled)}
                      className={`relative w-11 h-6 rounded-full pressable ${
                        pack.enabled ? 'bg-emerald-500' : 'bg-zinc-700'
                      }`}
                      title={pack.enabled ? 'Отключить пак' : 'Включить пак'}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                          pack.enabled ? 'left-[22px]' : 'left-0.5'
                        }`}
                      />
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`Удалить пак озвучки «${pack.name}»?`)) {
                          onDeleteSoundPack(pack.id);
                        }
                      }}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 pressable"
                      title="Удалить пак"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Kill Messages Editor (lang/menu.csv) */}
        <div
          className="border rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
                <MessageSquareText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">Редактор надписей убийств</h2>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Меняет «Самолёт уничтожен», «Цель уничтожена» и т.д. через{' '}
                  <code className="font-mono">lang/menu.csv</code>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>testLocalization</span>
                <button
                  disabled={!config?.exists}
                  onClick={() => onToggleTestLocalization(!config?.testLocalization)}
                  className={`relative w-11 h-6 rounded-full pressable ${
                    config?.testLocalization ? 'bg-emerald-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                      config?.testLocalization ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              {killMessages?.langExists && (
                <button
                  onClick={() => window.wtApi.openWtSubdir('lang')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] pressable"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <FolderOpen className="w-3 h-3" />
                  lang
                </button>
              )}
            </div>
          </div>

          {!killMessages?.langExists ? (
            <div
              className="p-4 rounded-xl border text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Папка <code className="font-mono">lang/</code> ещё не создана. Включи переключатель{' '}
              <b>testLocalization</b> справа, <b>один раз запусти и закрой War Thunder</b> — игра сама выгрузит{' '}
              <code className="font-mono">lang/menu.csv</code>, и здесь откроется редактор всех надписей!
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>Пресеты для «Уничтожен»:</span>
                {KILL_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() =>
                      setDraftMsgs((prev) => ({
                        ...prev,
                        'exp_reasons/kill': { ru: p.ru, en: p.en },
                        'exp_reasons/kill_gm': { ru: p.ru, en: p.en },
                        'exp_reasons/kill_ship': { ru: p.ru, en: p.en },
                      }))
                    }
                    className="px-2 py-0.5 rounded-md border text-[10px] font-semibold pressable hover:border-white/25"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {killMessages.entries.map((entry) => {
                  const val = draftMsgs[entry.key] || { ru: entry.ru, en: entry.en };
                  return (
                    <div
                      key={entry.key}
                      className="p-3 rounded-xl border space-y-1.5"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <p className="text-[11px] font-semibold">{entry.labelRu}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={val.ru}
                          onChange={(e) =>
                            setDraftMsgs((prev) => ({
                              ...prev,
                              [entry.key]: { ...val, ru: e.target.value },
                            }))
                          }
                          placeholder="RU"
                          className="border rounded-lg px-2 py-1 text-xs outline-none"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <input
                          value={val.en}
                          onChange={(e) =>
                            setDraftMsgs((prev) => ({
                              ...prev,
                              [entry.key]: { ...val, en: e.target.value },
                            }))
                          }
                          placeholder="EN"
                          className="border rounded-lg px-2 py-1 text-xs outline-none"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  disabled={!killMessages.hasBackup}
                  onClick={onRestoreKillMessages}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border disabled:opacity-40 text-xs pressable"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Сбросить
                </button>
                <button
                  onClick={() => onSaveKillMessages(draftMsgs)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold pressable"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <Save className="w-3.5 h-3.5" />
                  Сохранить надписи
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Mod inventories */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionCard
            title="Озвучки (sound/mod)"
            icon={<Volume2 className="w-4 h-4 text-violet-400" />}
            subdir="sound/mod"
            files={inventory.sounds}
            emptyText="Нет установленных .bank файлов. Скачай озвучку во вкладке WT Live."
            onDelete={onDeleteFile}
          />
          <SectionCard
            title="Прицелы (UserSights)"
            icon={<Crosshair className="w-4 h-4 text-sky-400" />}
            subdir="UserSights"
            files={inventory.sights}
            emptyText="Папка UserSights пуста."
            onDelete={onDeleteFile}
            onPreview={async (file) => {
              try {
                const parsed = await window.wtApi.parseSightBlk(file.fullPath);
                setSightPreview(parsed);
              } catch {
                // ignore broken sight file
              }
            }}
          />
          <SectionCard
            title="Ангары"
            icon={<Building2 className="w-4 h-4 text-amber-400" />}
            subdir=""
            files={inventory.hangars}
            emptyText="Кастомных .blk-ангаров в корне игры не найдено."
            onDelete={onDeleteFile}
          />
          <SectionCard
            title="Миссии (UserMissions)"
            icon={<Map className="w-4 h-4 text-emerald-400" />}
            subdir="UserMissions"
            files={inventory.missions}
            emptyText="Папка UserMissions пуста."
            onDelete={onDeleteFile}
          />
        </div>
      </div>

      <SightPreviewModal sight={sightPreview} onClose={() => setSightPreview(null)} />
    </div>
  );
};
