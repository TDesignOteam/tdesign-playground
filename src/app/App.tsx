import { useRef } from 'react';
import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { useComparison } from '../comparison/hooks';
import { EditorPanel } from '../editor/components';
import { useCompiler } from '../editor/hooks';
import initialDemo from '../examples/Demo.tsx?raw';
import { VersionCard } from '../preview/components';
import { ComparisonToolbar, PreviewGrid, WorkspaceHeader } from './components';
import { useWorkspace, useWorkspaceLayout } from './hooks';

import styles from './App.module.css';

import type { FC } from 'react';
import type { EditorView } from 'codemirror';
import type { ShareResult } from './types';

export const App: FC<ShareResult> = ({ snapshot: shared, error: shareError }) => {
  const editor = useRef<EditorView | null>(null);
  const workspace = useWorkspace(shared);
  const { draft, previews, themeMode, versionsReady, catalogState } = workspace;
  const layout = useWorkspaceLayout(previews);
  const { run, compiling, error: compileError, compile } = useCompiler(workspace.initialSource, Boolean(shareError));
  const { state, controls } = useComparison(previews.map(panel => panel.id), shared
    ? {
        primaryId: shared.primaryId,
        enabled: shared.syncEnabled,
        visualDiff: shared.visualDiff,
      }
    : {});

  function runSource() {
    compile(editor.current?.state.doc.toString() ?? draft);
  }

  function resetSource() {
    const view = editor.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: initialDemo } });
    compile(initialDemo);
  }

  function addPreview() {
    const id = workspace.addPreview();
    controls.addPreview(id);
    layout.revealAddedPreview(id);
  }

  return (
    <div className={styles.workspace}>
      <WorkspaceHeader
        addDisabled={!catalogState.catalog}
        compiling={compiling}
        shareDisabled={!versionsReady}
        snapshot={{ source: draft, panels: previews, primaryId: state.primaryId, syncEnabled: state.enabled, visualDiff: state.visualDiff, theme: themeMode }}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        onAddPreview={addPreview}
        onRun={runSource}
        onToggleSource={layout.toggleSource}
        onToggleTheme={() => workspace.setThemeMode(mode => mode === 'dark' ? 'light' : 'dark')}
      />
      {shareError && <Alert className="mx-td-5 mt-td-4 flex-none" message={shareError} theme="warning" />}
      {compileError && (
        <Alert className="mx-td-5 mt-td-4 max-h-[min(12rem,30dvh)] overflow-auto" message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{compileError}</pre>} theme="error" />
      )}
      {versionsReady && (
        <div className="mt-td-8 flex-none [margin-inline:var(--workspace-inset)] max-[620px]:mt-td-5">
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
      )}
      {!catalogState.catalog && !catalogState.error && (
        <div className="text-td-body-sm mt-td-4 flex-none [margin-inline:var(--workspace-inset)] text-td-secondary">
          正在同步 npm 版本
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
            initialSource={workspace.initialSource}
            onChange={workspace.setDraft}
            onReset={resetSource}
            onRun={() => { if (!compiling) runSource(); }}
          />
        </section>
        {versionsReady && (
          <PreviewGrid layout={layout} previews={previews}>
            {({ id, position, version }) => (
              <VersionCard
                connection={controls}
                isPrimary={state.primaryId === id}
                position={position}
                previewId={id}
                prPackages={workspace.prPackages}
                releases={workspace.releases}
                removeDisabledReason={previews.length === 1 ? '至少保留一个预览面板' : undefined}
                revision={state.revision}
                run={run}
                syncEnabled={state.enabled}
                themeMode={themeMode}
                version={version}
                waiting={state.waiting}
                onChange={(version) => {
                  workspace.changeVersion(id, version);
                  if (state.enabled) controls.restart();
                }}
                onPrPackageLoaded={workspace.addPrPackage}
                onReloadAll={controls.restart}
                onRemove={() => {
                  if (controls.removePreview(id)) workspace.removePreview(id);
                }}
              />
            )}
          </PreviewGrid>
        )}
      </main>
    </div>
  );
};
