import { useEffect, useLayoutEffect, useState } from 'react';

import { applyTheme, loadThemePreference, saveThemePreference } from '../common/theme';
import { usePlayground } from './context';
import { preserveWorkspace, restoreWorkspace } from './hmr';
import { WorkspaceContent } from './modules/workspace';
import { createWorkspaceStore, WorkspaceContext } from './store/workspace';

import type { FC } from 'react';
import type { Environment } from '../common/config';
import type { ThemeMode } from '../common/theme';
import type { ShareSnapshot } from './modules/share';

interface Props {
  environment: Environment;
  packages?: string[];
  snapshot?: ShareSnapshot;
  warning?: string;
}

export const App: FC<Props> = ({ environment, packages, snapshot, warning }) => {
  const blocked = Boolean(snapshot);

  const { examples, storagePrefix } = usePlayground();
  const example = examples[environment.exampleFile].source;

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference(storagePrefix));

  const [store] = useState(() => {
    const restored = import.meta.hot && !snapshot ? restoreWorkspace(storagePrefix, environment) : undefined;

    return createWorkspaceStore({
      draft: restored?.draft,
      environment,
      packages: restored?.packages ?? packages,
      snapshot: restored?.snapshot ?? snapshot,
      themeMode,
    });
  });

  useLayoutEffect(() => {
    if (import.meta.hot && !blocked) return preserveWorkspace(storagePrefix, store, example);
  }, [blocked, example, storagePrefix, store]);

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
        shareWarning={warning}
        themeMode={themeMode}
        onToggleTheme={toggleTheme}
      />
    </WorkspaceContext.Provider>
  );
};
