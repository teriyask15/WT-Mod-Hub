import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import type { UpdateState, WtValidation } from '../../electron/core/types.ts';
import type { Lang } from '../i18n.ts';

interface SettingsTabProps {
  validation: WtValidation | null;
  watchDownloads: boolean;
  autoUpdate: boolean;
  minimizeToTray: boolean;
  lang: Lang;
  updateState: UpdateState | null;
  onToggleWatchDownloads: (enabled: boolean) => Promise<void>;
  onToggleAutoUpdate: (enabled: boolean) => Promise<void>;
  onToggleMinimizeToTray: (enabled: boolean) => Promise<void>;
  onChangeLang: (lang: Lang) => void;
  onCheckUpdates: () => Promise<void>;
  onInstallUpdate: () => Promise<void>;
  onPickFolder: () => Promise<void>;
  onAutoDetect: () => Promise<void>;
}

const StatusRow: React.FC<{ label: string; ok: boolean; detail?: string }> = ({
  label,
  ok,
  detail,
}) => (
  <div
    className="flex items-center justify-between px-4 py-3 rounded-xl border"
    style={{
      backgroundColor: 'var(--bg-inset)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div>
      <p className="text-xs font-medium">{label}</p>
      {detail && (
        <p className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {detail}
        </p>
      )}
    </div>
    {ok ? (
      <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400">
        <CheckCircle2 className="w-4 h-4" />
        OK
      </span>
    ) : (
      <span className="flex items-center gap-1 text-xs font-semibold text-rose-400">
        <XCircle className="w-4 h-4" />
        Не найдено
      </span>
    )}
  </div>
);

export const SettingsTab: React.FC<SettingsTabProps> = ({
  validation,
  watchDownloads,
  autoUpdate,
  minimizeToTray,
  lang,
  updateState,
  onToggleWatchDownloads,
  onToggleAutoUpdate,
  onToggleMinimizeToTray,
  onChangeLang,
  onCheckUpdates,
  onInstallUpdate,
  onPickFolder,
  onAutoDetect,
}) => {
  return (
    <div className="flex flex-col h-full">
      <div
        className="shrink-0 px-6 py-4 border-b theme-transition"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <h1 className="text-lg font-bold tracking-tight">Настройки</h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
          Путь к игре War Thunder и проверка системных компонентов
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-6 max-w-3xl space-y-5">
        <div
          className="border rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h2 className="text-sm font-bold">Папка War Thunder</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Укажи корневую папку игры (где лежит <code className="font-mono">config.blk</code>)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              readOnly
              value={validation?.wtPath || 'Не указано'}
              className="flex-1 border rounded-xl px-3.5 py-2.5 text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              onClick={onPickFolder}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-semibold text-xs pressable shrink-0"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
                boxShadow: '0 8px 20px -8px var(--glow)',
              }}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Выбрать
            </button>
            <button
              onClick={onAutoDetect}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border font-medium text-xs pressable shrink-0"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Search className="w-3.5 h-3.5" />
              Автопоиск
            </button>
          </div>
        </div>

        <div
          className="border rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold">Автообновление с GitHub</h2>
                <span
                  className="text-[10px] font-mono px-2 py-0.5 rounded-md border"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  v{updateState?.currentVersion || '0.3.0'}
                </span>
              </div>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Автоматически проверяет и скачивает новые релизы из{' '}
                <code className="font-mono">teriyask15/WT-Mod-Hub</code> в фоне.
              </p>
            </div>
            <button
              onClick={() => onToggleAutoUpdate(!autoUpdate)}
              className={`relative w-12 h-6 rounded-full shrink-0 pressable ${
                autoUpdate ? 'bg-emerald-500' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                  autoUpdate ? 'left-[26px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div
            className="p-3.5 rounded-xl border space-y-2.5"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {updateState?.message || 'Ожидание проверки…'}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={onCheckUpdates}
                  disabled={updateState?.status === 'checking' || updateState?.status === 'downloading'}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-50 pressable"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${updateState?.status === 'checking' ? 'animate-spin' : ''}`}
                  />
                  Проверить
                </button>
                {updateState?.status === 'ready' && (
                  <button
                    onClick={onInstallUpdate}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold pressable"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Обновить
                  </button>
                )}
                <button
                  onClick={() =>
                    window.wtApi.openExternal('https://github.com/teriyask15/WT-Mod-Hub/releases')
                  }
                  className="p-1.5 rounded-lg border pressable"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                  title="Открыть релизы на GitHub"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {updateState?.status === 'downloading' && (
              <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${updateState.progress || 0}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        <div
          className="border rounded-2xl p-5 flex items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h2 className="text-sm font-bold">Сворачивать в трей при закрытии</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Приложение тихо работает в трее, следит за «Загрузками» и проверяет обновления с GitHub.
            </p>
          </div>
          <button
            onClick={() => onToggleMinimizeToTray(!minimizeToTray)}
            className={`relative w-12 h-6 rounded-full shrink-0 pressable ${
              minimizeToTray ? 'bg-emerald-500' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                minimizeToTray ? 'left-[26px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div
          className="border rounded-2xl p-5 flex items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h2 className="text-sm font-bold">Язык интерфейса / Language</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Переключение навигации и подписей RU / EN
            </p>
          </div>
          <div
            className="flex items-center p-1 rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {(['ru', 'en'] as const).map((code) => (
              <button
                key={code}
                onClick={() => onChangeLang(code)}
                className="px-3 py-1 rounded-lg text-xs font-bold uppercase pressable"
                style={{
                  backgroundColor: lang === code ? 'var(--accent)' : 'transparent',
                  color: lang === code ? 'var(--accent-fg)' : 'var(--text-secondary)',
                }}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        <div
          className="border rounded-2xl p-5 flex items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h2 className="text-sm font-bold">Автоподхват из папки «Загрузки»</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Если скачаешь <code className="font-mono">.zip / .rar / .7z / .bank</code> в обычном браузере — появится кнопка установки в 1 клик.
            </p>
          </div>
          <button
            onClick={() => onToggleWatchDownloads(!watchDownloads)}
            className={`relative w-12 h-6 rounded-full shrink-0 pressable ${
              watchDownloads ? 'bg-emerald-500' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                watchDownloads ? 'left-[26px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div
          className="border rounded-2xl p-5 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <h2 className="text-sm font-bold mb-3">Проверка окружения</h2>
          <StatusRow label="Корневая папка игры" ok={Boolean(validation?.exists)} />
          <StatusRow label="config.blk" ok={Boolean(validation?.hasConfigBlk)} />
          <StatusRow label="UserSkins (скины)" ok={Boolean(validation?.hasUserSkins)} />
          <StatusRow
            label="sound/mod (озвучки)"
            ok={Boolean(validation?.hasSoundMod)}
            detail="Создаётся автоматически при установке озвучки"
          />
          <StatusRow
            label="UserSights (прицелы)"
            ok={Boolean(validation?.hasUserSights)}
            detail="Создаётся автоматически при установке прицела"
          />
          <StatusRow label="UserMissions (миссии)" ok={Boolean(validation?.hasUserMissions)} />
          <StatusRow
            label="Архиватор 7-Zip (.zip / .rar / .7z)"
            ok={Boolean(validation?.sevenZipPath)}
            detail={validation?.sevenZipPath || 'Не найден (будет работать только .zip)'}
          />
        </div>

        <div
          className="border rounded-2xl p-4 text-xs leading-relaxed"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <b style={{ color: 'var(--text-primary)' }}>Безопасность для античита (EAC):</b> WT Mod
          Hub работает исключительно с официальными пользовательскими папками (
          <code className="font-mono">UserSkins</code>, <code className="font-mono">UserSights</code>
          , <code className="font-mono">UserMissions</code>, <code className="font-mono">sound/mod</code>
          ) и файлом <code className="font-mono">config.blk</code>. Процесс игры и её память не
          затрагиваются.
        </div>
      </div>
    </div>
  );
};
