import { useLayoutEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Alert, Button, Dialog } from 'tdesign-react';

import { recordingRequiresPanel, replayTargets } from '@playground/common/record';
import { ComparisonToolbar } from '@playground/core/modules/comparison/components/ComparisonToolbar';
import { EditorPanel } from '@playground/core/modules/editor';
import { PreviewGrid, VersionCard } from '@playground/core/modules/preview';
import { unchangedTargets } from '@playground/core/store/record';
import { useWorkspaceHeader } from '@playground/core/store/workspace';

import { WorkspaceHeader } from '../WorkspaceHeader';
import { useWorkspacePanels, useWorkspaceSource } from './hooks';
import { useAutomation } from './useAutomation';

import type { CSSProperties, FC } from 'react';
import type { Environment } from '@playground/common/config';
import type { ThemeMode } from '@playground/common/theme';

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
  useAutomation(source, blocked && !shareWarning);
  const pendingShare = blocked && !source.started;

  const previews = useWorkspacePanels();
  const { layout } = previews;

  const { loaded, phase, recordableIds, recording } = useWorkspaceHeader();
  const ids = previews.panels.map(panel => panel.id);
  const targets = recording ? replayTargets(recording, ids) : [];

  const [initialPanels] = useState(previews.panels);
  const [pendingRemoval, setPendingRemoval] = useState<number>();

  const compileError = useRef<HTMLDivElement>(null);
  const pendingRun = useRef(false);
  const previewSection = useRef<HTMLElement>(null);

  const frozen = Boolean(phase);
  const layoutLocked = frozen && phase !== 'recording';

  // 窄屏仅在手动运行后定位到结果，首次加载和自动编译保留阅读位置
  useLayoutEffect(() => {
    if (!pendingRun.current || source.compiling) return;

    pendingRun.current = false;
    if (!layout.narrowLayout) return;

    const target = source.error ? compileError.current : previewSection.current;
    target?.scrollIntoView({ block: 'start' });
  }, [layout.narrowLayout, source.artifactId, source.compiling, source.error]);

  function shareIssue() {
    if (!recording) return;
    if (source.error) return '编译失败';
    if (source.compiling) return '正在编译';
    if (source.edited) return '请先运行当前源码';

    if (pendingShare) {
      // 未改动的分享链接可以直接转发，无需执行其中的代码
      if (unchangedTargets(initialPanels, previews.panels, targets)) return;
      return '请先运行示例';
    }

    if (targets.some(id => !loaded[id] || !recordableIds.includes(id))) {
      return '预览尚未就绪';
    }
  }

  function requestRemoval(id: number) {
    if (recording && recordingRequiresPanel(recording, id)) {
      setPendingRemoval(id);
      return;
    }

    previews.remove(id);
  }

  function run() {
    if (frozen || source.compiling) return;

    pendingRun.current = layout.narrowLayout;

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
        useLoadedVersions={!source.edited && !source.error && !source.compiling && !pendingShare}
        versions={previews.versions}
        onAddPreview={previews.add}
        onRun={run}
        onToggleSource={layout.toggleSource}
        onToggleTheme={onToggleTheme}
      />
      {shareWarning && (
        <Alert
          className="workspace__alert"
          closeBtn
          message={shareWarning}
          theme="warning"
        />
      )}
      {source.error && (
        <Alert
          ref={compileError}
          className="workspace__alert workspace__alert--compile"
          closeBtn
          message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{source.error}</pre>}
          theme="error"
          title={(
            <div className="flex flex-wrap gap-x-td-4 items-baseline">
              编译失败
              {source.artifactId !== undefined && (
                <span className="text-td-body-sm font-normal text-td-secondary">预览仍显示上次运行结果</span>
              )}
            </div>
          )}
        />
      )}
      {previews.error && previews.versions && (
        <Alert
          className="workspace__alert"
          closeBtn
          message={(
            <>
              无法获取 npm 版本列表：
              {previews.error}
              <Button
                size="small"
                variant="text"
                onClick={previews.retry}
              >
                重试
              </Button>
            </>
          )}
          theme="error"
        />
      )}
      <main
        className={classNames('workspace__content', {
          'workspace__content--source-maximized': layout.sourceMaximized,
          'workspace__content--source-visible': layout.sourceVisible,
        })}
        style={{ '--source-size': layout.sourceWidth ? `${layout.sourceWidth}px` : undefined } as CSSProperties}
      >
        <div className="workspace__comparison">
          <ComparisonToolbar
            compileForReplay={pendingShare || source.edited ? source.compileForReplay : undefined}
            edited={source.edited}
            targets={targets}
            onEqualize={layout.equalize}
            onRevealAll={layout.restore}
            onRevealPanel={layout.revealPreview}
          />
        </div>
        <section
          ref={(node) => { if (node) node.inert = layoutLocked || !layout.sourceVisible; }}
          className="workspace__source-panel"
        >
          <EditorPanel
            canReset={source.canReset}
            canRollback={source.canRollback}
            compiling={source.compiling}
            edited={source.edited}
            editor={source.editor}
            environment={environment}
            initialSource={source.initialSource}
            maximized={layout.sourceMaximized}
            onChange={source.setDraft}
            onReset={() => source.reset(frozen)}
            onRollback={source.rollback}
            onRun={run}
            onToggleMaximize={layout.toggleMaximizeSource}
          />
        </section>
        <button
          className="workspace__divider"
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
        <PreviewGrid
          frozen={layoutLocked}
          layout={layout}
          previews={previews.panels}
          sectionRef={previewSection}
        >
          {({ id, position }) => (
            <VersionCard
              position={previews.multiple ? position : undefined}
              previewId={id}
              solo={layout.hidden.length === previews.panels.length - 1}
              onHide={() => layout.hide(id)}
              onMaximize={() => layout.maximize(id)}
              onRemove={() => requestRemoval(id)}
              onRestore={layout.restore}
              onRetry={previews.retry}
            />
          )}
        </PreviewGrid>
      </main>
      {pendingRemoval !== undefined && (
        <Dialog
          confirmBtn={{
            content: '确认',
            theme: 'danger',
          }}
          header="删除面板？"
          placement="center"
          theme="warning"
          visible
          width="min(420px, calc(100vw - 32px))"
          onClose={() => setPendingRemoval(undefined)}
          onConfirm={() => {
            setPendingRemoval(undefined);
            previews.remove(pendingRemoval);
          }}
        >
          删除此面板会一并删除整段录制。
        </Dialog>
      )}
    </div>
  );
};
