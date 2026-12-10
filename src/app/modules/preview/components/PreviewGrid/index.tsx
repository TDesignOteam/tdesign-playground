import { Fragment } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';

import styles from './index.module.css';

import type { FC, ReactNode, RefObject } from 'react';

interface Props {
  layout: {
    minPreviewWidth: number;
    narrowLayout: boolean;
    previewGrid: RefObject<HTMLDivElement>;
    previewTrackWidth: number;
  };
  previews: { id: number }[];
  children: (preview: { id: number; position: number }) => ReactNode;
}

export const PreviewGrid: FC<Props> = ({ previews, layout, children }) => {
  const { minPreviewWidth, narrowLayout, previewGrid, previewTrackWidth } = layout;

  return (
    <section className="flex flex-col min-h-0 min-w-0">
      <div ref={previewGrid} className={styles.previewScroll}>
        <div
          className={styles.previewTrack}
          style={{ minWidth: previewTrackWidth }}
        >
          <Group className={styles.previewGroup} disabled={narrowLayout}>
            {previews.map(({ id }, index) => (
              <Fragment key={id}>
                {index > 0 && <Separator className={styles.previewSeparator} />}
                <Panel
                  id={String(id)}
                  className={styles.previewPanel}
                  minSize={minPreviewWidth}
                >
                  {children({ id, position: index + 1 })}
                </Panel>
              </Fragment>
            ))}
          </Group>
        </div>
      </div>
    </section>
  );
};
