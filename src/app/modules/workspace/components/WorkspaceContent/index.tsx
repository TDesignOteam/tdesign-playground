import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { ComparisonToolbar } from '../../../comparison';
import { EditorPanel } from '../../../editor';
import { PreviewGrid, PreviewLoading, VersionCard } from '../../../preview';
import { WorkspaceHeader } from '../WorkspaceHeader';
import { useWorkspacePanels, useWorkspaceSource } from './hooks';

import styles from './index.module.css';

import type { FC } from 'react';
import type { Framework } from '../../../../../common/framework';
import type { ThemeMode } from '../../../../../common/theme';
import type { WorkspaceSettings } from '../../../../store/workspace';

interface Props {
  framework: Framework;
  initialSource?: string;
  shareError?: string;
  themeMode: ThemeMode;
  onFrameworkChange: (next: Framework, settings: WorkspaceSettings) => void;
  onToggleTheme: () => void;
}

export const WorkspaceContent: FC<Props> = ({ framework, initialSource, shareError, themeMode, onFrameworkChange, onToggleTheme }) => {
  const source = useWorkspaceSource(framework, initialSource, Boolean(shareError));
  const previews = useWorkspacePanels();

  const { layout } = previews;

  return (
    <div className={styles.workspace}>
      <WorkspaceHeader
        compiling={source.compiling}
        draft={source.draft}
        sourceVisible={layout.sourceVisible}
        themeMode={themeMode}
        versions={previews.versions}
        onAddPreview={previews.add}
        onFrameworkChange={onFrameworkChange}
        onRun={source.runSource}
        onToggleSource={layout.toggleSource}
        onToggleTheme={onToggleTheme}
      />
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
          className={classNames(styles.comparison, { [styles.comparisonVisible]: previews.multiple })}
        >
          <div className={styles.comparisonContent}>
            <ComparisonToolbar onPrimaryChange={layout.revealPreview} />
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
      <main className={classNames(styles.content, { [styles.sourceVisible]: layout.sourceVisible })}>
        <section className={styles.sourcePanel}>
          <EditorPanel
            canReset={source.canReset}
            compiling={source.compiling}
            edited={source.edited}
            editor={source.editor}
            framework={framework}
            initialSource={source.initialSource}
            onChange={source.setDraft}
            onReset={source.resetSource}
            onRun={source.runSource}
          />
        </section>
        {previews.loading && (
          <section className={styles.previewLoading}>
            <PreviewLoading text="正在加载版本" />
          </section>
        )}
        {previews.versions && (
          <PreviewGrid layout={layout} previews={previews.panels}>
            {({ id, position }) => (
              <VersionCard
                position={previews.multiple ? position : undefined}
                previewId={id}
                onRemove={() => previews.remove(id)}
              />
            )}
          </PreviewGrid>
        )}
      </main>
    </div>
  );
};
