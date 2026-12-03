import { Fragment } from 'react';
import classNames from 'classnames';
import { Group, Panel, Separator } from 'react-resizable-panels';

import styles from './index.module.css';

import type { FC, ReactNode } from 'react';
import type { useWorkspaceLayout } from '../../hooks';

interface Props {
  children: (preview: { id: number; position: number; version: string }) => ReactNode;
  layout: ReturnType<typeof useWorkspaceLayout>;
  previews: { id: number; version: string }[];
}

export const PreviewGrid: FC<Props> = ({ previews, layout, children }) => {
  const { previewGrid, previewTrackWidth, narrowLayout, enteringPreviewId } = layout;
  return (
    <section className="flex flex-col min-h-0 min-w-0">
      <div ref={previewGrid} className={styles.previewScroll}>
        <div
          className={styles.previewTrack}
          style={{ minWidth: previewTrackWidth }}
        >
          <Group className={styles.previewGroup} disabled={narrowLayout}>
            {previews.map(({ id, version }, index) => (
              <Fragment key={id}>
                {index > 0 && <Separator className={styles.previewSeparator} />}
                <Panel
                  id={String(id)}
                  className={classNames(styles.previewPanel, { [styles.enteringPreview]: enteringPreviewId === id })}
                  minSize={360}
                >
                  {children({ id, position: index + 1, version })}
                </Panel>
              </Fragment>
            ))}
          </Group>
        </div>
      </div>
    </section>
  );
};
