import { useState } from 'react';
import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { ComparisonToolbar } from '@app/modules/comparison';
import { EditorPanel } from '@app/modules/editor';
import { PreviewGrid, PreviewLoading, VersionCard } from '@app/modules/preview';

import { WorkspaceHeader } from '../WorkspaceHeader';
import { useWorkspacePanels, useWorkspaceSource } from './hooks';

import type { CSSProperties, FC } from 'react';
import type { WorkspaceSettings } from '@app/store/workspace';
import type { Framework } from '@common/framework';
import type { ThemeMode } from '@common/theme';

import './index.less';

interface Props {
  blocked: boolean;
  framework: Framework;
  initialSource?: string;
  shareError?: string;
  themeMode: ThemeMode;
  onFrameworkChange?: (next: Framework, settings: WorkspaceSettings) => void;
  onToggleTheme: () => void;
}

export const WorkspaceContent: FC<Props> = ({ blocked, framework, initialSource, shareError, themeMode, onFrameworkChange, onToggleTheme }) => {
  const source = useWorkspaceSource(framework, initialSource, blocked);
  const previews = useWorkspacePanels();

  const { layout } = previews;
  const [noticeClosed, setNoticeClosed] = useState(false);
  const pendingShare = blocked && !shareError && !source.started;

  return (
    <div className="workspace">
      <WorkspaceHeader
        compiling={source.compiling}
        draft={source.draft}
        pendingShare={pendingShare}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        versions={previews.versions}
        onAddPreview={previews.add}
        onFrameworkChange={onFrameworkChange}
        onRun={source.run}
        onShowNotice={pendingShare && noticeClosed ? () => setNoticeClosed(false) : undefined}
        onToggleSource={layout.toggleSource}
        onToggleTheme={onToggleTheme}
      />
      {pendingShare && !noticeClosed && (
        <Alert
          className="mx-td-5 mt-td-4 flex-none"
          closeBtn="关闭"
          message="请先检查源码和依赖，确认可信后再运行。请勿输入密码或密钥。"
          theme="warning"
          onClose={() => setNoticeClosed(true)}
        />
      )}
      {shareError && <Alert className="mx-td-5 mt-td-4 flex-none" message={shareError} theme="warning" />}
      {source.error && (
        <Alert
          className="mx-td-5 mt-td-4 max-h-[min(12rem,30dvh)] overflow-auto"
          message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{source.error}</pre>}
          theme="error"
        />
      )}
      {previews.versions && (
        <div
          ref={(element) => { if (element) element.inert = !previews.multiple; }}
          className={classNames('workspace__comparison', { 'workspace__comparison--visible': previews.multiple })}
        >
          <div className="min-h-0 overflow-hidden">
            <ComparisonToolbar onPrimaryChange={layout.revealPreview} onRevealAll={layout.restore} />
          </div>
        </div>
      )}
      {previews.error && (
        <Alert
          className="mx-td-5 mt-td-4 flex-none"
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
        className={classNames('workspace__content', { 'workspace__content--source-visible': layout.sourceVisible })}
        style={{ '--source-size': layout.sourceWidth ? `${layout.sourceWidth}px` : undefined } as CSSProperties}
      >
        <section ref={(node) => { if (node) node.inert = !layout.sourceVisible; }} className="workspace__source-panel">
          <EditorPanel
            canReset={source.canReset}
            compiling={source.compiling}
            edited={source.edited}
            editor={source.editor}
            framework={framework}
            initialSource={source.initialSource}
            onChange={source.setDraft}
            onReset={source.reset}
            onRun={source.run}
          />
        </section>
        <button
          className="workspace__divider preview-grid__separator"
          disabled={!layout.sourceVisible}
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
          <PreviewGrid layout={layout} previews={previews.panels}>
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
