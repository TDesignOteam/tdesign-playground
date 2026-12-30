import { isFramework } from '@playground/common/framework';
import { isThemeMode } from '@playground/common/theme';

import type { CompiledExample } from '@playground/common/config';
import type { ThemeMode } from '@playground/common/theme';

export interface PreviewLibrary {
  library: string;
  libraryCss: string;
  pkgCommit?: string;
  version: string;
}

export type ModuleScripts = Record<string, string>;

export interface PreviewAssets extends PreviewLibrary {
  extensions?: ModuleScripts;
  runtimes: ModuleScripts;
}

/**
 * 父页面发给预览 iframe 的运行指令
 */
export interface RunMessage extends PreviewAssets, Pick<CompiledExample, 'css' | 'framework' | 'javascript'> {
  channel: 'playground-run';
  icons?: string;
  themeMode: ThemeMode;
}

export interface ThemeMessage {
  channel: 'playground-theme';
  themeMode: ThemeMode;
}

interface PreviewReadyEvent {
  type: 'ready';
}

interface PreviewDiagnosticEvent {
  data: string;
  type: 'error' | 'warning';
}

/**
 * 预览 iframe 上报给父页面的挂载状态和诊断信息
 */
type PreviewEvent = PreviewDiagnosticEvent | PreviewReadyEvent;

export const MAX_ERROR_LENGTH = 4096;
export const PREVIEW_RESPONSE_TIMEOUT = 10_000;

export function isRunMessage(value: unknown): value is RunMessage {
  if (!value || typeof value !== 'object' || !('channel' in value) || value.channel !== 'playground-run') {
    return false;
  }
  return 'javascript' in value && typeof value.javascript === 'string'
    && 'framework' in value && isFramework(value.framework)
    && (!('extensions' in value) || (value.extensions !== null && typeof value.extensions === 'object'
      && Object.values(value.extensions).every(script => typeof script === 'string')))
    && (!('icons' in value) || typeof value.icons === 'string')
    && (!('css' in value) || typeof value.css === 'string')
    && 'runtimes' in value && value.runtimes !== null && typeof value.runtimes === 'object'
    && Object.values(value.runtimes).every(script => typeof script === 'string')
    && 'library' in value && typeof value.library === 'string'
    && 'libraryCss' in value && typeof value.libraryCss === 'string'
    && 'version' in value && typeof value.version === 'string'
    && 'themeMode' in value && isThemeMode(value.themeMode);
}

export function isThemeMessage(value: unknown): value is ThemeMessage {
  return Boolean(value && typeof value === 'object' && 'channel' in value && value.channel === 'playground-theme'
    && 'themeMode' in value && isThemeMode(value.themeMode));
}

export function isPreviewEvent(value: unknown): value is PreviewEvent {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'ready') return true;
  if (value.type !== 'error' && value.type !== 'warning') return false;
  return 'data' in value && typeof value.data === 'string' && value.data.length <= MAX_ERROR_LENGTH;
}
