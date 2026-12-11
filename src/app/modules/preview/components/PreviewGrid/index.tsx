import { Fragment } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';

import type { FC, ReactNode, RefObject } from 'react';

import './index.less';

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
    <section className="preview-grid">
      <div ref={previewGrid} className="preview-grid__scroll">
        <div
          className="preview-grid__track"
          style={{ minWidth: previewTrackWidth }}
        >
          <Group className="preview-grid__group" disabled={narrowLayout}>
            {previews.map(({ id }, index) => (
              <Fragment key={id}>
                {index > 0 && <Separator className="preview-grid__separator" />}
                <Panel
                  id={String(id)}
                  className="preview-grid__panel"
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
