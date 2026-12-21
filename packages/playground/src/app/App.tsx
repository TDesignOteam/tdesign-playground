import { useEffect, useLayoutEffect, useState } from 'react';

import { WorkspaceContent } from '@app/modules/workspace';
import { useProject } from '@app/project';
import { createWorkspaceStore, WorkspaceContext } from '@app/store/workspace';
import { applyTheme, loadThemePreference, saveThemePreference } from '@common/theme';

import type { FC } from 'react';
import type { ShareSnapshot } from '@app/modules/share';
import type { Environment } from '@common/project';
import type { ThemeMode } from '@common/theme';

interface Props {
  environment: Environment;
  packages?: string[];
  snapshot?: ShareSnapshot;
  warning?: string;
}

export const App: FC<Props> = ({ environment, snapshot, warning, packages }) => {
  const { storagePrefix } = useProject();
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference(storagePrefix));
  const blocked = Boolean(snapshot);
  const [store] = useState(() => createWorkspaceStore({
    blocked,
    environment,
    packages,
    snapshot,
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
        shareWarning={warning}
        themeMode={themeMode}
        onToggleTheme={toggleTheme}
      />
    </WorkspaceContext.Provider>
  );
};
