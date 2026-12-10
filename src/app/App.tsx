import { useEffect, useLayoutEffect, useState } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { applyTheme, isThemeMode } from '../common/theme';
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

const THEME_STORAGE_KEY = 'tdesign-playground-theme';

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
    let errorMessage: ReturnType<typeof MessagePlugin.error> | undefined;
    const unsubscribe = store.subscribe(({ comparison }, previous) => {
      if (comparison.error === previous.comparison.error) return;
      errorMessage?.then(message => message.close());
      errorMessage = comparison.error
        ? MessagePlugin.error({ closeBtn: true, content: comparison.error, duration: 0 })
        : undefined;
    });

    return () => {
      unsubscribe();
      store.getState().controls.dispose();
      errorMessage?.then(message => message.close());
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

function loadThemePreference() {
  try {
    const mode = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(mode)) return mode;
  } catch {
    // 存储不可用时使用默认主题
  }
  return 'light';
}

function saveThemePreference(mode: ThemeMode) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // 存储不可用时仍允许切换当前页面的主题
  }
}
