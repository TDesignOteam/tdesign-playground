import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { ComparisonToolbar } from '@app/modules/comparison';
import { EditorPanel } from '@app/modules/editor';
import { PreviewGrid, PreviewLoading, VersionCard } from '@app/modules/preview';
import { recordingIssue } from '@app/store/recording';
import { useWorkspaceHeader } from '@app/store/workspace';

import { WorkspaceHeader } from '../WorkspaceHeader';
import { useWorkspaceNotice, useWorkspacePanels, useWorkspaceSource } from './hooks';

import type { CSSProperties, FC } from 'react';
import type { Environment } from '@common/project';
import type { ThemeMode } from '@common/theme';

import './index.less';

interface Props {
  blocked: boolean;
  environment: Environment;
  initialSource?: string;
  shareError?: string;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
}

export const WorkspaceContent: FC<Props> = ({ blocked, environment, initialSource, shareError, themeMode, onToggleTheme }) => {
  const source = useWorkspaceSource(environment, initialSource, blocked);
  const previews = useWorkspacePanels();

  const { phase, recording, recorded, loaded } = useWorkspaceHeader();
  const issue = recording && recorded && previews.versions
    ? recordingIssue(recorded, recording, source.draft, themeMode, previews.versions, loaded)
    : undefined;
  const frozen = Boolean(phase);
  const { layout } = previews;
  const pendingShare = blocked && !shareError && !source.started;
  const notice = useWorkspaceNotice(blocked, pendingShare);

  function run() {
    if (frozen) return;

    if (layout.sourceMaximized) layout.toggleMaximizeSource();
    source.run();
  }

  return (
    <div className="workspace">
      <WorkspaceHeader
        blocked={blocked}
        compiling={source.compiling}
        draft={source.draft}
        pendingShare={pendingShare}
        recordingIssue={issue}
        showSafetyHelp={notice.showSafetyHelp}
        sourceMaximized={layout.sourceMaximized}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        versions={previews.versions}
        onAddPreview={previews.add}
        onRun={run}
        onToggleSource={layout.toggleSource}
        onToggleTheme={onToggleTheme}
      />
      {notice.message && (
        <Alert
          className="mx-td-5 mt-td-4 flex-none"
          closeBtn
          message={notice.message}
          theme="warning"
          onClose={notice.close}
        />
      )}
      {shareError && <Alert className="mx-td-5 mt-td-4 flex-none" closeBtn message={shareError} theme="warning" />}
      {source.error && (
        <Alert
          className="mx-td-5 mt-td-4 max-h-[min(12rem,30dvh)] overflow-auto"
          closeBtn
          message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{source.error}</pre>}
          theme="error"
        />
      )}
      {previews.versions && (
        <div className="workspace__comparison">
          <ComparisonToolbar
            edited={source.edited}
            recordingIssue={issue}
            runShared={pendingShare ? source.run : undefined}
            onPrimaryChange={layout.revealPreview}
            onRevealAll={layout.restore}
          />
        </div>
      )}
      {previews.error && (
        <Alert
          className="mx-td-5 mt-td-4 flex-none"
          closeBtn
          message={(
            <>
              无法获取 npm 版本列表：
              {previews.error}
              <Button size="small" variant="text" onClick={previews.retry}>重试</Button>
            </>
          )}
          theme="error"
        />
      )}
      <main
        className={classNames('workspace__content', {
          'workspace__content--source-visible': layout.sourceVisible,
          'workspace__content--source-maximized': layout.sourceMaximized,
        })}
        style={{ '--source-size': layout.sourceWidth ? `${layout.sourceWidth}px` : undefined } as CSSProperties}
      >
        <section ref={(node) => { if (node) node.inert = frozen || !layout.sourceVisible; }} className="workspace__source-panel">
          <EditorPanel
            canReset={source.canReset}
            compiling={source.compiling}
            edited={source.edited}
            editor={source.editor}
            environment={environment}
            initialSource={source.initialSource}
            maximized={layout.sourceMaximized}
            undoCount={source.undoCount}
            onChange={source.setDraft}
            onReset={source.reset}
            onRollback={source.rollback}
            onRun={run}
            onToggleMaximize={layout.toggleMaximizeSource}
          />
        </section>
        <button
          className="workspace__divider preview-grid__separator"
          disabled={frozen || !layout.sourceVisible || layout.sourceMaximized}
          title="拖动调整源码宽度，双击恢复默认宽度"
          type="button"
          onDoubleClick={() => layout.setSourceWidth(undefined)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') layout.setSourceWidth(undefined);
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

            event.preventDefault();
            const width = event.currentTarget.previousElementSibling!.getBoundingClientRect().width;
            layout.setSourceWidth(width + (event.key === 'ArrowLeft' ? -24 : 24));
          }}
          onPointerDown={(event) => {
            if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const divider = event.currentTarget;
            if (!divider.hasPointerCapture(event.pointerId)) return;

            const left = divider.previousElementSibling!.getBoundingClientRect().left;
            layout.setSourceWidth(Math.max(240, event.clientX - left - divider.clientWidth / 2));
          }}
        />
        {previews.loading && (
          <section className="workspace__preview-loading">
            <PreviewLoading text="正在加载版本" />
          </section>
        )}
        {previews.versions && (
          <PreviewGrid frozen={frozen} layout={layout} previews={previews.panels}>
            {({ id, position }) => (
              <VersionCard
                position={previews.multiple ? position : undefined}
                previewId={id}
                solo={layout.hidden.length === previews.panels.length - 1}
                onHide={() => layout.hide(id)}
                onMaximize={() => layout.maximize(id)}
                onRemove={() => previews.remove(id)}
                onRestore={layout.restore}
              />
            )}
          </PreviewGrid>
        )}
      </main>
    </div>
  );
};
