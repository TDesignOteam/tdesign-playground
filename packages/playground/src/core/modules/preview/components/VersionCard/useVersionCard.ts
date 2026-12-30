import { useCallback } from 'react';

import { useWorkspacePanel } from '@playground/core/store/workspace';

import type { VersionChange } from '@playground/core/modules/workspace/types';

export function useVersionCard(previewId: number) {
  const { artifactId, controls, revision, updateVersion, ...panel } = useWorkspacePanel(previewId);
  const previewKey = JSON.stringify([panel.version, panel.runtimeVersion, panel.extensions, artifactId, revision]);

  const selectVersion = useCallback((change: VersionChange) => updateVersion(previewId, change), [previewId, updateVersion]);
  const setPrimary = useCallback(() => controls.setPrimary(previewId), [controls, previewId]);

  return {
    ...panel,
    previewKey,
    selectVersion,
    setPrimary,
  };
}
