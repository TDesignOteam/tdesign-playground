import { useEffect, useLayoutEffect, useState } from 'react';

import { WorkspaceContent } from '@app/modules/workspace';
import { useProject } from '@app/project';
import { createWorkspaceStore, WorkspaceContext } from '@app/store/workspace';
import { applyTheme, loadThemePreference, saveThemePreference } from '@common/theme';

import type { FC } from 'react';
import type { ShareResult } from '@app/modules/share';
import type { Environment } from '@common/project';
import type { ThemeMode } from '@common/theme';

interface Props extends ShareResult {
  environment: Environment;
  packages?: string[];
}

export const App: FC<Props> = ({ environment, snapshot, error, packages }) => {
  const { storagePrefix } = useProject();
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference(storagePrefix));
  const blocked = Boolean(snapshot || error);
  const [store] = useState(() => createWorkspaceStore({
    blocked,
    comparison: snapshot && {
      primaryId: snapshot.primaryId,
      enabled: snapshot.syncEnabled,
      visualDiff: snapshot.visualDiff,
    },
    environment,
    packages,
    panels: snapshot?.panels,
    recording: snapshot?.recording,
    review: snapshot?.review,
    themeMode,
  }));

  useLayoutEffect(() => applyTheme(themeMode), [themeMode]);

  useLayoutEffect(() => {
    if (store.getState().themeMode !== themeMode) store.setState({ themeMode });
  }, [store, themeMode]);

  useEffect(() => () => store.getState().controls.dispose(), [store]);

  function toggleTheme() {
    const next = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    saveThemePreference(next, storagePrefix);
  }

  return (
    <WorkspaceContext.Provider value={store}>
      <WorkspaceContent
        blocked={blocked}
        environment={environment}
        initialSource={snapshot?.source}
        shareError={error}
        themeMode={themeMode}
        onToggleTheme={toggleTheme}
      />
    </WorkspaceContext.Provider>
  );
};
