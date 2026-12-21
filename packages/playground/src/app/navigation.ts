import type { Environment } from '@common/project';
import type { WorkspaceSettings } from './store/workspace';

export function resolveEnvironment(environments: Environment[], requested: string | null, preference: string | null) {
  if (requested !== null) return environments.find(env => env.framework === requested);
  return environments.find(env => env.framework === preference) ?? environments[0];
}

export function hasWorkspaceChanges(snapshot: WorkspaceSettings, environment: Environment, example: string) {
  const { panels, source, primaryId, syncEnabled, visualDiff } = snapshot;

  return Boolean(snapshot.review || snapshot.recording) || source !== example || !syncEnabled || !visualDiff || primaryId !== 1 || panels.length !== 2
    || panels.some(panel => panel.version !== environment.version || panel.extensions?.length);
}
