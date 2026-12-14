import { useEffect, useLayoutEffect, useState } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { applyTheme, loadThemePreference, saveThemePreference } from '../common/theme';
import { previewNumber } from './modules/preview';
import { WorkspaceContent } from './modules/workspace';
import { createWorkspaceStore, WorkspaceContext } from './store/workspace';

import type { FC } from 'react';
import type { Framework } from '../common/framework';
import type { ThemeMode } from '../common/theme';
import type { ShareResult } from './modules/share';
import type { WorkspaceSettings } from './store/workspace';

interface Props extends ShareResult {
  initialFramework: Framework;
}

export const App: FC<Props> = ({ initialFramework, snapshot, error }) => {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference());
  const [settings, setSettings] = useState<Partial<Record<Framework, WorkspaceSettings>>>(() => ({ [initialFramework]: snapshot }));
  const [workspace, setWorkspace] = useState(() => createWorkspace(initialFramework, themeMode, snapshot, error));

  const { framework, initialSource, shareError, store } = workspace;
  useLayoutEffect(() => applyTheme(themeMode), [themeMode]);

  useLayoutEffect(() => {
    if (store.getState().themeMode !== themeMode) store.setState({ themeMode });
  }, [store, themeMode]);

  useEffect(() => {
    let error: ReturnType<typeof MessagePlugin.error> | undefined;
    const unsubscribe = store.subscribe(({ comparison, panels }, previous) => {
      const { primaryId, syncErrors } = comparison;
      if (syncErrors === previous.comparison.syncErrors) return;

      error?.then(message => message.close());
      error = undefined;
      for (const [index, { id }] of panels.entries()) {
        const syncError = syncErrors[id];
        if (syncError === undefined || syncError === previous.comparison.syncErrors[id]) continue;

        const content = id === primaryId
          ? `主面板同步失败：${syncError}`
          : `预览面板 ${previewNumber(index + 1)} 同步已暂停：${syncError}`;

        error = MessagePlugin.error({ closeBtn: true, content, duration: 0 });
        break;
      }
    });

    return () => {
      unsubscribe();
      store.getState().controls.dispose();
      error?.then(message => message.close());
    };
  }, [store]);

  function changeFramework(next: Framework, current: WorkspaceSettings) {
    if (next === framework) return;

    setSettings(saved => ({ ...saved, [framework]: current }));
    setWorkspace(createWorkspace(next, themeMode, settings[next]));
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
        framework={framework}
        initialSource={initialSource}
        shareError={shareError}
        themeMode={themeMode}
        onFrameworkChange={changeFramework}
        onToggleTheme={toggleTheme}
      />
    </WorkspaceContext.Provider>
  );
};

function createWorkspace(framework: Framework, themeMode: ThemeMode, initial?: WorkspaceSettings, shareError?: string) {
  const store = createWorkspaceStore({
    blocked: Boolean(shareError),
    comparison: initial && {
      primaryId: initial.primaryId,
      enabled: initial.syncEnabled,
      visualDiff: initial.visualDiff,
    },
    framework,
    panels: initial?.panels,
    themeMode,
  });
  return { framework, initialSource: initial?.source, shareError, store };
}
