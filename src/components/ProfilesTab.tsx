import React, { useState } from 'react';
import {
  BookmarkPlus,
  Building2,
  Check,
  Layers,
  Play,
  Shield,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { ModProfile } from '../../electron/core/types.ts';

interface ProfilesTabProps {
  profiles: ModProfile[];
  currentEnabledSkinsCount: number;
  currentEnabledPacksCount: number;
  currentHangar: string | null;
  onSaveProfile: (name: string, description: string) => Promise<void>;
  onApplyProfile: (profileId: string, name: string) => Promise<void>;
  onApplyVanilla: () => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
}

export const ProfilesTab: React.FC<ProfilesTabProps> = ({
  profiles,
  currentEnabledSkinsCount,
  currentEnabledPacksCount,
  currentHangar,
  onSaveProfile,
  onApplyProfile,
  onApplyVanilla,
  onDeleteProfile,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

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
          <h1 className="text-lg font-bold tracking-tight">Профили модов</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Переключение наборов скинов, озвучек и ангара в один клик
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl font-semibold text-xs pressable"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
            boxShadow: '0 8px 20px -8px var(--glow)',
          }}
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          Сохранить текущий набор
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5 max-w-5xl">
        {/* Built-in Current & Vanilla Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="spring-card rounded-2xl p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="p-2 rounded-xl"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">Текущий активный набор</h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Снимок пойдёт в новый профиль
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className="px-2.5 py-1 rounded-lg border font-mono tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                Скины: {currentEnabledSkinsCount}
              </span>
              <span
                className="px-2.5 py-1 rounded-lg border font-mono tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                Озвучки: {currentEnabledPacksCount}
              </span>
              <span
                className="px-2.5 py-1 rounded-lg border font-mono truncate max-w-[200px]"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {currentHangar || 'Стандартный ангар'}
              </span>
            </div>
          </div>

          <div className="spring-card rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">Чистая игра (Vanilla)</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Отключает все скины, озвучки и кастомный ангар. Файлы <b>не удаляются</b>.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                if (window.confirm('Переключиться на чистый клиент (все моды будут временно отключены)?')) {
                  onApplyVanilla();
                }
              }}
              className="self-start flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold pressable"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Play className="w-3.5 h-3.5 text-emerald-400" />
              Применить чистый режим
            </button>
          </div>
        </div>

        {/* Saved Profiles */}
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text-muted)' }}>
            Сохранённые профили ({profiles.length})
          </h2>

          {profiles.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed p-10 text-center"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <p className="text-sm font-medium">Пока нет сохранённых профилей</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                Нажми «Сохранить текущий набор», чтобы запомнить текущие скины, озвучки и ангар.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profiles.map((profile) => (
                <div
                  key={profile.id}
                  className="spring-card rounded-2xl p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold truncate">{profile.name}</h3>
                      {profile.description && (
                        <p className="text-xs mt-0.5 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                          {profile.description}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => {
                        if (window.confirm(`Удалить профиль «${profile.name}»?`)) {
                          onDeleteProfile(profile.id);
                        }
                      }}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 pressable shrink-0"
                      title="Удалить профиль"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono tabular-nums"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Layers className="w-3 h-3" />
                      {profile.enabledSkins.length}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono tabular-nums"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Volume2 className="w-3 h-3" />
                      {profile.enabledSoundPacks.length}
                    </span>
                    {profile.hangarBlk && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono truncate max-w-[160px]"
                        style={{
                          backgroundColor: 'var(--bg-inset)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Building2 className="w-3 h-3 shrink-0" />
                        {profile.hangarBlk}
                      </span>
                    )}
                  </div>

                  <div className="pt-2 border-t flex justify-end" style={{ borderColor: 'var(--border-subtle)' }}>
                    <button
                      onClick={() => onApplyProfile(profile.id, profile.name)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-semibold text-xs pressable"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      <Play className="w-3 h-3" />
                      Применить
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Profile Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="border rounded-2xl w-full max-w-md p-5 shadow-2xl animate-modal"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">Новый профиль модов</h3>
              <button
                onClick={() => setShowCreate(false)}
                className="text-zinc-400 hover:text-zinc-100 pressable"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted)' }}>
                  Название
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Например: Аниме-пак / Реализм"
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                  autoFocus
                />
              </div>
              <div>
                <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted)' }}>
                  Описание (необязательно)
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Для каких режимов / настроения"
                  className="w-full border rounded-xl px-3 py-2 text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setShowCreate(false)}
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
                disabled={!name.trim()}
                onClick={async () => {
                  await onSaveProfile(name.trim(), description.trim());
                  setName('');
                  setDescription('');
                  setShowCreate(false);
                }}
                className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg disabled:opacity-40 font-semibold text-xs pressable"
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
    </div>
  );
};
