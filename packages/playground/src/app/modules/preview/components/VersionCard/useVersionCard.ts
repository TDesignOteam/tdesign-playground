import { useCallback } from 'react';

import { useWorkspacePanel } from '@app/store/workspace';

import type { VersionChange } from '@app/modules/workspace/types';

export function useVersionCard(previewId: number) {
  const { artifactId, revision, controls, updateVersion, ...panel } = useWorkspacePanel(previewId);
  const selectVersion = useCallback((change: VersionChange) => updateVersion(previewId, change), [previewId, updateVersion]);
  const setPrimary = useCallback(() => controls.setPrimary(previewId), [controls, previewId]);
  const previewKey = JSON.stringify([panel.version, panel.extensions, artifactId, revision]);
  return { ...panel, previewKey, selectVersion, setPrimary };
}
