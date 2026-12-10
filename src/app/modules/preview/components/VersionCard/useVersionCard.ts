import { useState } from 'react';

import { useWorkspacePanel } from '../../../../store/workspace';

export function useVersionCard(previewId: number) {
  const {
    controls,
    isPrimary,
    locked,
    removeDisabled,
    revision,
    runId,
    syncEnabled,
    syncError,
    version,
    waiting,
    updateVersion,
  } = useWorkspacePanel(previewId);

  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState<string>();

  const previewKey = `${version}-${runId}-${revision}-${attempt}`;

  function refreshPackage() {
    if (syncEnabled) {
      setRefreshKey(`${version}-${runId}-${revision + 1}-${attempt}`);
      controls.restart();
      return;
    }
    const nextAttempt = attempt + 1;
    setAttempt(nextAttempt);
    setRefreshKey(`${version}-${runId}-${revision}-${nextAttempt}`);
  }

  function selectVersion(source: string) {
    if (source === version) {
      refreshPackage();
      return;
    }
    setRefreshKey(undefined);
    updateVersion(previewId, source);
  }

  return {
    isPrimary,
    locked,
    previewKey,
    refreshPrPackage: refreshKey === previewKey,
    removeDisabled,
    syncError,
    version,
    waiting,
    selectVersion,
  };
}
