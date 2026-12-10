import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { Alert, Button, MessagePlugin } from 'tdesign-react';

import { applyTheme, loadThemePreference, saveThemePreference } from '../common/theme';
import { EditorPanel } from '../editor/components';
import { useCompiler } from '../editor/hooks';
import { exampleSources } from '../examples';
import { PreviewLoading, VersionCard } from '../preview/components';
import { useVersionCatalog } from '../preview/hooks';
import { createPreviewWorkspace, previewVersion, PreviewWorkspaceContext, usePreviewWorkspace } from '../preview/workspace';
import { ComparisonToolbar, PreviewGrid, WorkspaceHeader } from './components';
import { useWorkspaceLayout } from './hooks';

import styles from './App.module.css';

import type { FC } from 'react';
import type { EditorView } from 'codemirror';
import type { Framework } from '../common/framework';
import type { ThemeMode } from '../common/theme';
import type { ShareResult, WorkspaceSettings } from './types';

interface WorkspaceProps {
  framework: Framework;
  initial?: WorkspaceSettings;
  shareError?: string;
  themeMode: ThemeMode;
  onFrameworkChange: (next: Framework, settings: WorkspaceSettings) => void;
  onToggleTheme: () => void;
}

interface Props extends ShareResult {
  initialFramework: Framework;
}

const WorkspaceContent: FC<WorkspaceProps> = ({ framework, initial, shareError, themeMode, onFrameworkChange, onToggleTheme }) => {
  const editor = useRef<EditorView | null>(null);
  const initialDemo = exampleSources[framework];
  const initialSource = initial?.source ?? initialDemo;
  const [draft, setDraft] = useState(initialSource);
  const panels = usePreviewWorkspace(state => state.panels);
  const { catalog, error: catalogError } = usePreviewWorkspace(state => state.catalogState);
  const { run, compiling, error: compileError } = usePreviewWorkspace(state => state.compilation);
  const updateCompilation = usePreviewWorkspace(state => state.updateCompilation);
  const primaryId = usePreviewWorkspace(state => state.comparison.primaryId);
  const syncEnabled = usePreviewWorkspace(state => state.comparison.enabled);
  const visualDiff = usePreviewWorkspace(state => state.comparison.visualDiff);
  const controls = usePreviewWorkspace(state => state.controls);
  const addPanel = usePreviewWorkspace(state => state.addPreview);
  const removePanel = usePreviewWorkspace(state => state.removePreview);
  const retryCatalog = useVersionCatalog();
  const compile = useCompiler(framework, initialSource, Boolean(shareError), updateCompilation);
  const previews = useMemo(() => panels.map(panel => ({ id: panel.id, version: previewVersion(panel, catalog) })), [panels, catalog]);
  const versionsReady = previews.every(panel => Boolean(panel.version));
  const multiplePreviews = previews.length > 1;
  const layout = useWorkspaceLayout(previews, versionsReady);
  const canRerun = run?.trigger === 'manual' && draft === run.source;
  const settings = { source: draft, primaryId, syncEnabled, visualDiff };
  const loadingVersions = !versionsReady && !catalogError;

  function runSource() {
    if (compiling) return;
    compile(editor.current?.state.doc.toString() ?? draft, 'manual');
  }

  function resetSource() {
    const view = editor.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: initialDemo } });
    compile(initialDemo, 'automatic');
  }

  function addPreview() {
    layout.captureLayout();
    const id = addPanel();
    layout.revealAddedPreview(id);
  }

  return (
    <div className={styles.workspace}>
      <WorkspaceHeader
        addDisabled={!catalog}
        canRerun={canRerun}
        compiling={compiling}
        framework={framework}
        shareDisabled={!versionsReady}
        snapshot={{ ...settings, panels: previews, theme: themeMode }}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        onAddPreview={addPreview}
        onFrameworkChange={next => onFrameworkChange(next, { ...settings, panels: versionsReady ? previews : panels })}
        onRun={runSource}
        onToggleSource={layout.toggleSource}
        onToggleTheme={onToggleTheme}
      />
      {shareError && <Alert className="mx-td-5 mt-td-4 flex-none" message={shareError} theme="warning" />}
      {compileError && (
        <Alert className="mx-td-5 mt-td-4 max-h-[min(12rem,30dvh)] overflow-auto" message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{compileError}</pre>} theme="error" />
      )}
      {versionsReady && (
        <div
          ref={(element) => { if (element) element.inert = !multiplePreviews; }}
          className={classNames(styles.comparison, { [styles.comparisonVisible]: multiplePreviews })}
        >
          <div className={styles.comparisonContent}>
            <ComparisonToolbar
              onPrimaryChange={(id) => {
                controls.setPrimary(id);
                layout.revealPreview(id);
              }}
            />
          </div>
        </div>
      )}
      {catalogError && (
        <Alert
          className="mx-td-5 mt-td-4 flex-none"
          message={(
            <>
              无法获取 npm 版本列表：
              {catalogError}
              <Button size="small" variant="text" onClick={retryCatalog}>重试</Button>
            </>
          )}
          theme="error"
        />
      )}
      <main className={classNames(styles.content, { [styles.sourceVisible]: layout.sourceVisible })}>
        <section className={styles.sourcePanel}>
          <EditorPanel
            canReset={draft !== initialDemo}
            compiling={compiling}
            edited={Boolean(run && draft !== run.source)}
            editor={editor}
            framework={framework}
            initialSource={initialSource}
            onChange={setDraft}
            onReset={resetSource}
            onRun={runSource}
          />
        </section>
        {loadingVersions && (
          <section className={styles.previewLoading}>
            <PreviewLoading text="正在加载版本" />
          </section>
        )}
        {versionsReady && (
          <PreviewGrid layout={layout} previews={panels}>
            {({ id, position }) => (
              <VersionCard
                position={multiplePreviews ? position : undefined}
                previewId={id}
                onRemove={() => layout.dismissPreview(id, () => removePanel(id))}
              />
            )}
          </PreviewGrid>
        )}
      </main>
    </div>
  );
};

const Workspace: FC<WorkspaceProps> = (props) => {
  const { framework, initial, shareError, themeMode } = props;
  const [store] = useState(() => createPreviewWorkspace({
    blocked: Boolean(shareError),
    comparison: initial && { primaryId: initial.primaryId, enabled: initial.syncEnabled, visualDiff: initial.visualDiff },
    framework,
    panels: initial?.panels,
    themeMode,
  }));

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

  return (
    <PreviewWorkspaceContext.Provider value={store}>
      <WorkspaceContent {...props} />
    </PreviewWorkspaceContext.Provider>
  );
};

export const App: FC<Props> = ({ initialFramework, snapshot, error }) => {
  const [framework, setFramework] = useState(initialFramework);
  const [settings, setSettings] = useState<Partial<Record<Framework, WorkspaceSettings>>>(() => ({ [initialFramework]: snapshot }));
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => snapshot?.theme ?? loadThemePreference());
  const [shareError, setShareError] = useState(error);

  useLayoutEffect(() => applyTheme(themeMode), [themeMode]);

  function toggleTheme() {
    const next = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    saveThemePreference(next);
  }

  return (
    <Workspace
      key={framework}
      framework={framework}
      initial={settings[framework]}
      shareError={shareError}
      themeMode={themeMode}
      onFrameworkChange={(next, current) => {
        if (next === framework) return;
        setSettings(saved => ({ ...saved, [framework]: current }));
        setFramework(next);
        setShareError(undefined);
      }}
      onToggleTheme={toggleTheme}
    />
  );
};
