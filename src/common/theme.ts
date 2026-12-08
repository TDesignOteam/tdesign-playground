export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'tdesign-playground-theme';

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function loadThemePreference() {
  try {
    const mode = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(mode)) return mode;
  } catch {
    // 存储不可用时使用默认主题
  }
  return 'light';
}

export function saveThemePreference(mode: ThemeMode) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // 存储不可用时仍允许切换当前页面的主题
  }
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.setAttribute('theme-mode', mode);
}
