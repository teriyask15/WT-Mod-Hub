import React from 'react';
import { CheckCircle2, Download, FolderDown, Loader2, X, XCircle } from 'lucide-react';
import type { DetectedDownload, DownloadProgress } from '../../electron/core/types.ts';
import { formatBytes } from '../utils/format.ts';

interface DownloadToastProps {
  items: DownloadProgress[];
  detected: DetectedDownload[];
  onDismiss: (id: string) => void;
  onDismissDetected: (id: string) => void;
  onInstallDetected: (item: DetectedDownload) => void;
  onGoToSkins: () => void;
}

export const DownloadToast: React.FC<DownloadToastProps> = ({
  items,
  detected,
  onDismiss,
  onDismissDetected,
  onInstallDetected,
  onGoToSkins,
}) => {
  if (items.length === 0 && detected.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-96 max-w-[calc(100vw-2rem)]">
      {detected.map((ext) => (
        <div
          key={ext.id}
          className="backdrop-blur-md border rounded-2xl p-3.5 shadow-2xl animate-toast"
          style={{
            backgroundColor: 'rgba(18, 18, 22, 0.96)',
            borderColor: 'var(--border-hover)',
            boxShadow: '0 20px 44px -14px rgba(0, 0, 0, 0.8), 0 0 0 1px var(--glow)',
          }}
        >
          <div className="flex items-start gap-3">
            <FolderDown className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--accent)' }}>
                Найден архив в «Загрузках»
              </p>
              <p className="text-xs font-semibold truncate mt-0.5">{ext.filename}</p>
              <p className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {formatBytes(ext.sizeBytes)}
              </p>
              <div className="flex items-center gap-2 mt-2.5">
                <button
                  onClick={() => onInstallDetected(ext)}
                  className="px-3 py-1 rounded-lg text-[11px] font-semibold pressable"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  Установить в 1 клик
                </button>
                <button
                  onClick={() => onDismissDetected(ext.id)}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-zinc-400 hover:text-zinc-100 pressable"
                >
                  Скрыть
                </button>
              </div>
            </div>
            <button
              onClick={() => onDismissDetected(ext.id)}
              className="text-zinc-500 hover:text-zinc-200 shrink-0 pressable"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}

      {items.map((item) => {
        const percent =
          item.totalBytes > 0
            ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
            : 0;

        return (
          <div
            key={item.id}
            className="backdrop-blur-md border rounded-2xl p-3.5 shadow-2xl animate-toast"
            style={{
              backgroundColor: 'rgba(18, 18, 22, 0.94)',
              borderColor: 'var(--border-subtle)',
              boxShadow: '0 20px 44px -14px rgba(0, 0, 0, 0.75)',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 shrink-0">
                {item.status === 'downloading' && (
                  <Download className="w-4 h-4 animate-bounce" style={{ color: 'var(--accent)' }} />
                )}
                {item.status === 'installing' && (
                  <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent)' }} />
                )}
                {item.status === 'done' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {item.status === 'error' && <XCircle className="w-4 h-4 text-rose-400" />}
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold truncate">{item.filename}</p>
                <p
                  className="text-[11px] mt-0.5 leading-snug"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.message}
                </p>

                {item.status === 'downloading' && (
                  <div className="mt-2">
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-inset)' }}
                    >
                      <div
                        className="h-full transition-all duration-150 rounded-full"
                        style={{
                          width: `${percent}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                    <div
                      className="flex justify-between text-[10px] font-mono tabular-nums mt-1"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{formatBytes(item.receivedBytes)}</span>
                      <span>{item.totalBytes > 0 ? `${percent}%` : '…'}</span>
                    </div>
                  </div>
                )}

                {item.status === 'done' && item.installResult?.modType === 'skin' && (
                  <button
                    onClick={() => {
                      onGoToSkins();
                      onDismiss(item.id);
                    }}
                    className="mt-2 text-[11px] font-semibold pressable"
                    style={{ color: 'var(--accent)' }}
                  >
                    Открыть «Мои скины» →
                  </button>
                )}
              </div>

              <button
                onClick={() => onDismiss(item.id)}
                className="text-zinc-500 hover:text-zinc-200 shrink-0 pressable"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
