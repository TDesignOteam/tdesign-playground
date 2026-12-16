import { useEffect, useLayoutEffect, useState } from 'react';

import { WorkspaceContent } from '@app/modules/workspace';
import { createWorkspaceStore, WorkspaceContext } from '@app/store/workspace';
import { applyTheme, loadThemePreference, saveThemePreference } from '@common/theme';

import type { FC } from 'react';
import type { ShareResult } from '@app/modules/share';
import type { WorkspaceSettings } from '@app/store/workspace';
import type { Framework } from '@common/framework';
import type { ThemeMode } from '@common/theme';

interface Props extends ShareResult {
  initialFramework: Framework;
}

export const App: FC<Props> = ({ initialFramework, snapshot, error }) => {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference());
  const [settings, setSettings] = useState<Partial<Record<Framework, WorkspaceSettings>>>(() => ({ [initialFramework]: snapshot }));
  const [workspace, setWorkspace] = useState(() => createWorkspace(initialFramework, themeMode, snapshot, Boolean(snapshot || error)));

  const { framework, initialSource, blocked, store } = workspace;
  useLayoutEffect(() => applyTheme(themeMode), [themeMode]);

  useLayoutEffect(() => {
    if (store.getState().themeMode !== themeMode) store.setState({ themeMode });
  }, [store, themeMode]);

  useEffect(() => () => store.getState().controls.dispose(), [store]);

  function changeFramework(next: Framework, current: WorkspaceSettings) {
    if (snapshot || next === framework) return;

    const url = new URL(location.href);
    url.searchParams.set('framework', next);
    url.searchParams.delete('pr');
    if (error) url.hash = '';
    history.replaceState(history.state, '', url);

    setSettings(saved => ({ ...saved, [framework]: current }));
    setWorkspace(createWorkspace(next, themeMode, settings[next], false));
  }

  function toggleTheme() {
    const next = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    saveThemePreference(next);
  }

  return (
    <WorkspaceContext.Provider value={store}>
      <WorkspaceContent
        key={framework}
        blocked={blocked}
        framework={framework}
        initialSource={initialSource}
        shareError={blocked ? error : undefined}
        themeMode={themeMode}
        onFrameworkChange={blocked ? undefined : changeFramework}
        onToggleTheme={toggleTheme}
      />
    </WorkspaceContext.Provider>
  );
};

function createWorkspace(framework: Framework, themeMode: ThemeMode, initial: WorkspaceSettings | undefined, blocked: boolean) {
  const store = createWorkspaceStore({
    blocked,
    comparison: initial && {
      primaryId: initial.primaryId,
      enabled: initial.syncEnabled,
      visualDiff: initial.visualDiff,
    },
    framework,
    panels: initial?.panels,
    review: initial?.review,
    themeMode,
  });
  return { framework, initialSource: initial?.source, blocked, store };
}
