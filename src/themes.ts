export type ThemeId = 'nothing' | 'linear' | 'apple' | 'amber';

export interface ThemeDef {
  id: ThemeId;
  label: string;
  swatch: string;
  subtitle: string;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'nothing',
    label: 'Nothing',
    swatch: '#D71921',
    subtitle: 'Nothing X Tactical',
  },
  {
    id: 'linear',
    label: 'Linear',
    swatch: '#5E6AD2',
    subtitle: 'Linear Carbon',
  },
  {
    id: 'apple',
    label: 'Games',
    swatch: '#FE4B3C',
    subtitle: 'Apple Games',
  },
  {
    id: 'amber',
    label: 'HUD',
    swatch: '#F59E0B',
    subtitle: 'Tactical HUD',
  },
];

export const DEFAULT_THEME: ThemeId = 'nothing';

export function loadSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem('wtmodhub_theme');
    if (raw === 'nothing' || raw === 'linear' || raw === 'apple' || raw === 'amber') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_THEME;
}

export function applyTheme(theme: ThemeId): void {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem('wtmodhub_theme', theme);
  } catch {
    // ignore storage errors
  }
}
