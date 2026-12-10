import { useState } from 'react';

import { useWorkspacePanel } from '../../../../store/workspace';

export function useVersionCard(previewId: number) {
  const {
    controls,
    isPrimary,
    locked,
    removeDisabled,
    revision,
    artifactId,
    syncEnabled,
    syncError,
    version,
    waiting,
    updateVersion,
  } = useWorkspacePanel(previewId);

  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState<string>();

  const previewKey = `${version}-${artifactId}-${revision}-${attempt}`;

  function refreshPackage() {
    // 同步开启时通过重启推进修订号，否则只重试当前面板
    if (syncEnabled) {
      setRefreshKey(`${version}-${artifactId}-${revision + 1}-${attempt}`);
      controls.restart();
      return;
    }

    const nextAttempt = attempt + 1;
    setAttempt(nextAttempt);
    setRefreshKey(`${version}-${artifactId}-${revision}-${nextAttempt}`);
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
    refreshPkg: refreshKey === previewKey,
    removeDisabled,
    syncError,
    version,
    waiting,
    selectVersion,
  };
}
