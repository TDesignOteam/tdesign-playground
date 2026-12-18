import { isFramework } from '../framework';
import { isThemeMode } from '../theme';

import type { Framework } from '../framework';
import type { ThemeMode } from '../theme';

export interface PreviewAssets {
  compositionApi?: string;
  extensions?: Record<string, string>;
  library: string;
  libraryCss: string;
  pkgCommit?: string;
  runtime?: string;
  version: string;
}

/**
 * 父页面发给预览 iframe 的运行指令
 */
export interface RunMessage extends PreviewAssets {
  channel: 'playground-run';
  css?: string;
  framework: Framework;
  icons?: string;
  javascript: string;
  themeMode: ThemeMode;
}

export interface ThemeMessage {
  channel: 'playground-theme';
  themeMode: ThemeMode;
}

/**
 * 预览 iframe 上报给父页面的生命周期事件
 */
export type PreviewEvent = { type: 'mounted' } | { data: string; type: 'error' };
export type PreviewMessage = PreviewEvent & { channel: 'playground-preview' };

export function isRunMessage(value: unknown): value is RunMessage {
  if (!value || typeof value !== 'object' || !('channel' in value) || value.channel !== 'playground-run') return false;
  return 'javascript' in value && typeof value.javascript === 'string'
    && 'framework' in value && isFramework(value.framework)
    && (!('extensions' in value) || (value.extensions !== null && typeof value.extensions === 'object'
      && Object.values(value.extensions).every(script => typeof script === 'string')))
    && (!('icons' in value) || typeof value.icons === 'string')
    && (!('css' in value) || typeof value.css === 'string')
    && (!('runtime' in value) || typeof value.runtime === 'string')
    && (!('compositionApi' in value) || typeof value.compositionApi === 'string')
    && 'library' in value && typeof value.library === 'string'
    && 'libraryCss' in value && typeof value.libraryCss === 'string'
    && 'version' in value && typeof value.version === 'string'
    && 'themeMode' in value && isThemeMode(value.themeMode);
}

export function isThemeMessage(value: unknown): value is ThemeMessage {
  return Boolean(value && typeof value === 'object' && 'channel' in value && value.channel === 'playground-theme'
    && 'themeMode' in value && isThemeMode(value.themeMode));
}

export function isPreviewMessage(value: unknown): value is PreviewMessage {
  if (!value || typeof value !== 'object' || !('channel' in value) || value.channel !== 'playground-preview') return false;
  if (!('type' in value)) return false;
  return value.type === 'mounted'
    || (value.type === 'error' && 'data' in value && typeof value.data === 'string');
}
