export { MessageBridge } from './bridge';
export { extensionSource, parseExtension, resolveExtensions, toggleExtension, validExtensions } from './extensions';
export { COMPOSITION_API_VERSION, RUNTIMES } from './framework';
export { localRuntimeFiles, reactRuntimeFiles, vueRuntimeFiles } from './runtime';
export { loadThemePreference, saveThemePreference } from './theme';
export { isPreviewEvent, isSyncCommand, isSyncEvent, MAX_ERROR_LENGTH } from '@playground/common/protocol';
export { isRecording, MAX_DURATION, PLAYBACK_COMPLETION_DELAY_MS, Recorder } from '@playground/common/record';

export type { CompiledExample, Environment, ProjectConfig } from './config';
export type { Framework } from './framework';
export type { ReactRuntimeVersions } from './runtime';
export type { SyncAction, SyncCommand, SyncTarget, VisualCommand, VisualNode, VisualSnapshot } from '@playground/common/protocol';
export type { Recording } from '@playground/common/record';
