import type { Environment } from '@common/project';
import type { WorkspaceSettings } from './modules/workspace/types';

export function resolveEnvironment(environments: Environment[], requested: string | null, preference: string | null) {
  if (requested !== null) return environments.find(env => env.framework === requested);
  return environments.find(env => env.framework === preference) ?? environments[0];
}

export function hasWorkspaceChanges(snapshot: WorkspaceSettings | undefined, environment: Environment, example: string) {
  if (!snapshot || snapshot.review || snapshot.recording) return true;

  const { panels, primaryId, source, syncEnabled, visualDiff } = snapshot;

  return source !== example || !syncEnabled || !visualDiff || primaryId !== 1 || panels.length !== 2
    || panels.some(panel => panel.version !== environment.version || panel.extensions?.length || panel.runtimeVersion);
}
