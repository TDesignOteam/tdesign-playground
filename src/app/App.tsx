import { useEffect, useLayoutEffect, useState } from 'react';

import { WorkspaceContent } from '@app/modules/workspace';
import { createWorkspaceStore, WorkspaceContext } from '@app/store/workspace';
import { applyTheme, loadThemePreference, saveThemePreference } from '@common/theme';

import type { FC } from 'react';
import type { ShareResult } from '@app/modules/share';
import type { Framework } from '@common/framework';
import type { ThemeMode } from '@common/theme';

interface Props extends ShareResult {
  initialFramework: Framework;
}

export const App: FC<Props> = ({ initialFramework, snapshot, error }) => {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference());
  const blocked = Boolean(snapshot || error);
  const [store] = useState(() => createWorkspaceStore({
    blocked,
    comparison: snapshot && {
      primaryId: snapshot.primaryId,
      enabled: snapshot.syncEnabled,
      visualDiff: snapshot.visualDiff,
    },
    framework: initialFramework,
    panels: snapshot?.panels,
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
    saveThemePreference(next);
  }

  return (
    <WorkspaceContext.Provider value={store}>
      <WorkspaceContent
        blocked={blocked}
        framework={initialFramework}
        initialSource={snapshot?.source}
        shareError={error}
        themeMode={themeMode}
        onToggleTheme={toggleTheme}
      />
    </WorkspaceContext.Provider>
  );
};
