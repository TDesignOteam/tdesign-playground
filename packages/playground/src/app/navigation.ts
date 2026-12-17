import type { Environment } from '@common/project';
import type { WorkspaceSettings } from './store/workspace';

export function resolveEnvironment(environments: Environment[], requested: string | null, shared: boolean, preference: string | null) {
  // 早期 React 分享没有 framework，不能套用本机偏好。
  const framework = requested ?? (shared ? 'react' : preference);
  return environments.find(env => env.framework === framework) ?? (shared ? undefined : environments[0]);
}

export function hasWorkspaceChanges(snapshot: WorkspaceSettings, environment: Environment, example: string) {
  const { panels, source, primaryId, syncEnabled, visualDiff } = snapshot;

  return Boolean(snapshot.review || snapshot.recording) || source !== example || !syncEnabled || !visualDiff || primaryId !== 1 || panels.length !== 2
    || panels.some(panel => panel.version !== environment.version || panel.extensions?.length);
}
