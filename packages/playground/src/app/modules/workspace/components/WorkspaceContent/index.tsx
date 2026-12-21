import { useState } from 'react';
import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { ComparisonToolbar } from '@app/modules/comparison';
import { EditorPanel } from '@app/modules/editor';
import { PreviewGrid, VersionCard } from '@app/modules/preview';
import { useWorkspaceHeader } from '@app/store/workspace';
import { replayTargets } from '@common/recording';

import { WorkspaceHeader } from '../WorkspaceHeader';
import { useWorkspacePanels, useWorkspaceSource } from './hooks';

import type { CSSProperties, FC } from 'react';
import type { Environment } from '@common/project';
import type { ThemeMode } from '@common/theme';

import './index.less';

interface Props {
  blocked: boolean;
  environment: Environment;
  initialSource?: string;
  shareWarning?: string;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
}

export const WorkspaceContent: FC<Props> = ({ blocked, environment, initialSource, shareWarning, themeMode, onToggleTheme }) => {
  const source = useWorkspaceSource(environment, initialSource, blocked);
  const previews = useWorkspacePanels();
  const [initialPanels] = useState(previews.panels);

  const { phase, recording, loaded, recordableIds } = useWorkspaceHeader();
  const ids = previews.panels.map(panel => panel.id);
  const targets = recording ? replayTargets(recording, ids) : [];
  const issue = targets.some(id => !ids.includes(id)) ? '录制面板已删除' : undefined;
  const frozen = Boolean(phase);
  const layoutLocked = frozen && phase !== 'recording';
  const { layout } = previews;
  const pendingShare = blocked && !source.started;

  // 草稿与预览使用的依赖可能不同，只有当前运行就绪后才附带录制。
  function shareIssue() {
    if (!recording) return;
    if (issue) return issue + '，请重新录制。';
    if (source.error) return '请修复编译错误并重新运行，再分享操作。';
    // 未改动的分享链接可以直接转发，无需执行其中的代码
    if (pendingShare && !source.edited && previews.panels === initialPanels) return;
    if (source.edited || pendingShare) return '当前源码尚未运行，请先点击「运行并复现」再分享操作。';

    if (source.compiling || targets.some(id => !loaded[id] || !recordableIds.includes(id))) {
      return '录制涉及的面板尚未就绪，请确认运行成功后再分享操作。';
    }
  }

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
        recordingIssue={shareIssue()}
        sourceMaximized={layout.sourceMaximized}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        versions={previews.versions}
        onAddPreview={previews.add}
        onRun={run}
        onToggleSource={layout.toggleSource}
        onToggleTheme={onToggleTheme}
      />
      {shareWarning && <Alert className="mx-td-5 mt-td-4 flex-none" closeBtn message={shareWarning} theme="warning" />}
      {source.error && (
        <Alert
          className="mx-td-5 mt-td-4 max-h-[min(12rem,30dvh)] overflow-auto"
          closeBtn
          message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{source.error}</pre>}
          theme="error"
        />
      )}
      <div className="workspace__comparison">
        <ComparisonToolbar
          compileForReplay={pendingShare || source.edited ? source.compileForReplay : undefined}
          edited={source.edited}
          recordingIssue={issue}
          targets={targets}
          onEqualize={layout.equalize}
          onRevealAll={layout.restore}
          onRevealPanel={layout.revealPreview}
        />
      </div>
      {previews.error && previews.versions && (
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
        <section ref={(node) => { if (node) node.inert = layoutLocked || !layout.sourceVisible; }} className="workspace__source-panel">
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
            onReset={() => source.reset(frozen)}
            onRollback={source.rollback}
            onRun={run}
            onToggleMaximize={layout.toggleMaximizeSource}
          />
        </section>
        <button
          className="workspace__divider preview-grid__separator"
          disabled={layoutLocked || !layout.sourceVisible || layout.sourceMaximized}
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
        <PreviewGrid frozen={layoutLocked} layout={layout} previews={previews.panels}>
          {({ id, position }) => (
            <VersionCard
              position={previews.multiple ? position : undefined}
              previewId={id}
              solo={layout.hidden.length === previews.panels.length - 1}
              onHide={() => layout.hide(id)}
              onMaximize={() => layout.maximize(id)}
              onRemove={() => previews.remove(id)}
              onRestore={layout.restore}
              onRetry={previews.retry}
            />
          )}
        </PreviewGrid>
      </main>
    </div>
  );
};
