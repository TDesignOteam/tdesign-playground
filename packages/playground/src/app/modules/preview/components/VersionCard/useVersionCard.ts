import { useCallback } from 'react';

import { useWorkspacePanel } from '@app/store/workspace';

import type { VersionChange } from '@app/modules/workspace/types';

export function useVersionCard(previewId: number) {
  const { updateVersion, revision, artifactId, ...panel } = useWorkspacePanel(previewId);
  const selectVersion = useCallback((change: VersionChange) => updateVersion(previewId, change), [previewId, updateVersion]);
  const previewKey = JSON.stringify([panel.version, panel.extensions, artifactId, revision]);
  return { ...panel, previewKey, selectVersion };
}
