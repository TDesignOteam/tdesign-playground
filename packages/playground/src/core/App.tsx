import { useEffect, useLayoutEffect, useState } from 'react';

import { applyTheme, loadThemePreference, saveThemePreference } from '@playground/common/theme';
import { WorkspaceContent } from '@playground/core/modules/workspace';
import { createWorkspaceStore, WorkspaceContext } from '@playground/core/store/workspace';

import { usePlayground } from './context';

import type { FC } from 'react';
import type { Environment } from '@playground/common/config';
import type { ThemeMode } from '@playground/common/theme';
import type { ShareSnapshot } from '@playground/core/modules/share';

interface Props {
  environment: Environment;
  packages?: string[];
  snapshot?: ShareSnapshot;
  warning?: string;
}

export const App: FC<Props> = ({ environment, packages, snapshot, warning }) => {
  const blocked = Boolean(snapshot);

  const { storagePrefix } = usePlayground();

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference(storagePrefix));

  const [store] = useState(() => createWorkspaceStore({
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
