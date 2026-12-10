import { useLayoutEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { applyTheme, loadThemePreference, saveThemePreference } from '../common/theme';
import { useComparison } from '../comparison/hooks';
import { EditorPanel } from '../editor/components';
import { useCompiler } from '../editor/hooks';
import { exampleSources } from '../examples';
import { PreviewLoading, VersionCard } from '../preview/components';
import { ComparisonToolbar, PreviewGrid, WorkspaceHeader } from './components';
import { useWorkspace, useWorkspaceLayout } from './hooks';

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

const Workspace: FC<WorkspaceProps> = ({ framework, initial, shareError, themeMode, onFrameworkChange, onToggleTheme }) => {
  const editor = useRef<EditorView | null>(null);
  const workspace = useWorkspace(framework, initial);
  const { draft, previews, versionsReady, catalogState } = workspace;
  const multiplePreviews = previews.length > 1;
  const layout = useWorkspaceLayout(previews, versionsReady);
  const { run, compiling, error: compileError, compile } = useCompiler(framework, workspace.initialSource, Boolean(shareError));
  const { state, controls } = useComparison(previews.map(panel => panel.id), initial
    ? {
        primaryId: initial.primaryId,
        enabled: initial.syncEnabled,
        visualDiff: initial.visualDiff,
      }
    : {});
  const syncPreviews = multiplePreviews && state.enabled;
  const canRerun = run?.trigger === 'manual' && draft === run.source;
  const initialDemo = exampleSources[framework];
  const settings = { source: draft, primaryId: state.primaryId, syncEnabled: state.enabled, visualDiff: state.visualDiff };
  const loadingVersions = !versionsReady && !catalogState.error;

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
    const id = workspace.addPreview();
    controls.addPreview(id);
    layout.revealAddedPreview(id);
  }

  return (
    <div className={styles.workspace}>
      <WorkspaceHeader
        addDisabled={!catalogState.catalog}
        canRerun={canRerun}
        compiling={compiling}
        framework={framework}
        shareDisabled={!versionsReady}
        snapshot={{ ...settings, panels: previews, theme: themeMode }}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        onAddPreview={addPreview}
        onFrameworkChange={next => onFrameworkChange(next, { ...settings, panels: versionsReady ? previews : workspace.panels })}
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
              controls={controls}
              previewIds={previews.map(panel => panel.id)}
              state={state}
              onPrimaryChange={(id) => {
                controls.setPrimary(id);
                layout.revealPreview(id);
              }}
            />
          </div>
        </div>
      )}
      {catalogState.error && (
        <Alert
          className="mx-td-5 mt-td-4 flex-none"
          message={(
            <>
              无法获取 npm 版本列表：
              {catalogState.error}
              <Button size="small" variant="text" onClick={catalogState.retry}>重试</Button>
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
            initialSource={workspace.initialSource}
            onChange={workspace.setDraft}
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
          <PreviewGrid layout={layout} previews={previews}>
            {({ id, position, version }) => (
              <VersionCard
                compiling={compiling}
                connection={controls}
                framework={framework}
                isPrimary={state.primaryId === id}
                position={multiplePreviews ? position : undefined}
                previewId={id}
                prPackages={workspace.prPackages}
                releases={workspace.releases}
                removeDisabled={!multiplePreviews}
                revision={state.revision}
                run={run}
                syncEnabled={syncPreviews}
                syncError={state.paused[id]}
                themeMode={themeMode}
                version={version}
                waiting={syncPreviews && state.waiting}
                onChange={(version) => {
                  workspace.changeVersion(id, version);
                  if (syncPreviews) controls.restart();
                }}
                onPrPackageLoaded={workspace.addPrPackage}
                onReloadAll={controls.restart}
                onRemove={() => layout.dismissPreview(id, () => {
                  if (controls.removePreview(id)) workspace.removePreview(id);
                })}
              />
            )}
          </PreviewGrid>
        )}
      </main>
    </div>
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
