import { Fragment } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { Button } from 'tdesign-react';

import { previewNumber } from '../../utils';

import type { FC, ReactNode, RefObject } from 'react';
import type { GroupImperativeHandle } from 'react-resizable-panels';

import './index.less';

interface Props {
  layout: {
    group: RefObject<GroupImperativeHandle | null>;
    hidden: number[];
    minPreviewWidth: number;
    narrowLayout: boolean;
    previewGrid: RefObject<HTMLDivElement>;
    previewTrackWidth: number;
    onLayoutChanged: (sizes: Record<string, number>) => void;
    restore: () => void;
    show: (id: number) => void;
  };
  previews: { id: number }[];
  children: (preview: { id: number; position: number }) => ReactNode;
}

export const PreviewGrid: FC<Props> = ({ previews, layout, children }) => {
  const { minPreviewWidth, narrowLayout, previewGrid, previewTrackWidth } = layout;

  function equalize() {
    const equal = 100 / previews.length;
    layout.group.current?.setLayout(Object.fromEntries(previews.map(({ id }) => [id, equal])));
  }

  return (
    <section className="preview-grid">
      {layout.hidden.length > 0 && (
        <div className="pb-td-3 flex flex-wrap gap-td-3 items-center">
          <span className="text-td-secondary">已隐藏</span>
          {previews.map(({ id }, index) => layout.hidden.includes(id) && (
            <Button key={id} size="small" variant="outline" onClick={() => layout.show(id)}>
              {`显示 ${previewNumber(index + 1)}`}
            </Button>
          ))}
          {layout.hidden.length > 1 && <Button size="small" variant="text" onClick={layout.restore}>恢复全部</Button>}
        </div>
      )}
      <div ref={previewGrid} className="preview-grid__scroll">
        <div
          className="preview-grid__track"
          style={{ minWidth: previewTrackWidth }}
        >
          <Group className="preview-grid__group" disabled={narrowLayout} groupRef={layout.group} onLayoutChanged={layout.onLayoutChanged}>
            {previews.map(({ id }, index) => (
              <Fragment key={id}>
                {index > 0 && <Separator className="preview-grid__separator" disableDoubleClick title="拖动调整预览宽度，双击恢复等宽" onDoubleClick={equalize} />}
                <Panel
                  id={String(id)}
                  className="preview-grid__panel"
                  collapsible={previews.length > 1}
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
