export type Lang = 'ru' | 'en';

export const TRANSLATIONS = {
  ru: {
    nav_live: 'Каталог WT Live',
    nav_skins: 'Мои скины',
    nav_mods: 'Моды и Конфиг',
    nav_profiles: 'Профили',
    nav_settings: 'Настройки',
    wt_found: 'War Thunder найден',
    wt_missing: 'Путь не указан',
    wt_running: 'War Thunder запущен',
    theme: 'Тема',
    install_archive: 'Установить архив',
    skins_title: 'Мои скины',
    mods_title: 'Моды и config.blk',
    profiles_title: 'Профили модов',
    settings_title: 'Настройки',
    all_vehicles: 'Вся техника',
    select_mode: 'Выбрать',
    cancel_select: 'Отмена',
    clean_unused: 'Очистить мусор',
    enable: 'Вкл',
    disable: 'Выкл',
    delete: 'Удалить',
    reset: 'Сбросить',
    wt_running_warn:
      'War Thunder сейчас запущен (aces.exe). Закрой игру перед правкой config.blk — иначе игра перезапишет изменения при выходе.',
    kill_msg_title: 'Надписи убийств (Kill Messages)',
    kill_msg_sub: 'Редактирует lang/menu.csv (требуется testLocalization:b=yes в config.blk)',
    tray_title: 'Сворачивать в трей при закрытии',
    tray_sub: 'Приложение продолжит следить за «Загрузками» и проверять обновления с GitHub.',
    lang_title: 'Язык интерфейса',
    lang_sub: 'Переключение между русским и английским',
  },
  en: {
    nav_live: 'WT Live Catalog',
    nav_skins: 'My Skins',
    nav_mods: 'Mods & Config',
    nav_profiles: 'Profiles',
    nav_settings: 'Settings',
    wt_found: 'War Thunder found',
    wt_missing: 'Path not set',
    wt_running: 'War Thunder running',
    theme: 'Theme',
    install_archive: 'Install Archive',
    skins_title: 'My Skins',
    mods_title: 'Mods & config.blk',
    profiles_title: 'Mod Profiles',
    settings_title: 'Settings',
    all_vehicles: 'All vehicles',
    select_mode: 'Select',
    cancel_select: 'Cancel',
    clean_unused: 'Clean unused',
    enable: 'On',
    disable: 'Off',
    delete: 'Delete',
    reset: 'Reset',
    wt_running_warn:
      'War Thunder is currently running (aces.exe). Close the game before editing config.blk or changes may be overwritten on exit.',
    kill_msg_title: 'Custom Kill Messages',
    kill_msg_sub: 'Edits lang/menu.csv (requires testLocalization:b=yes in config.blk)',
    tray_title: 'Minimize to system tray on close',
    tray_sub: 'Keeps watching Downloads and checking GitHub updates in background.',
    lang_title: 'Interface language',
    lang_sub: 'Switch between Russian and English',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.ru;

export function t(lang: Lang, key: TranslationKey): string {
  return TRANSLATIONS[lang][key];
}

export function loadSavedLang(): Lang {
  try {
    const raw = localStorage.getItem('wtmodhub_lang');
    if (raw === 'ru' || raw === 'en') return raw;
  } catch {
    // ignore
  }
  return 'ru';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem('wtmodhub_lang', lang);
  } catch {
    // ignore
  }
}
