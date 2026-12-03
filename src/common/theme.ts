export type ThemeMode = 'light' | 'dark';

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.setAttribute('theme-mode', mode);
}
