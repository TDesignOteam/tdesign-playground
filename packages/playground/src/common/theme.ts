export type ThemeMode = 'light' | 'dark';

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function loadThemePreference(storagePrefix: string) {
  try {
    const mode = localStorage.getItem(storagePrefix + '-theme');
    if (isThemeMode(mode)) return mode;
  } catch {
    // 存储不可用时使用默认主题
  }
  return 'light';
}

export function saveThemePreference(mode: ThemeMode, storagePrefix: string) {
  try {
    localStorage.setItem(storagePrefix + '-theme', mode);
  } catch {
    // 存储不可用时仍允许切换当前页面的主题
  }
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.setAttribute('theme-mode', mode);
}
