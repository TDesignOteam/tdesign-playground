import { Fragment } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { BrowseIcon, BrowseOffIcon } from 'tdesign-icons-react';
import { Button } from 'tdesign-react';

import { previewNumber } from '../../utils';

import type { FC, ReactNode, RefObject } from 'react';
import type { GroupImperativeHandle } from 'react-resizable-panels';

import './index.less';

interface Props {
  frozen: boolean;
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

export const PreviewGrid: FC<Props> = ({ frozen, previews, layout, children }) => {
  const { minPreviewWidth, narrowLayout, previewGrid, previewTrackWidth } = layout;

  function equalize() {
    const equal = 100 / previews.length;
    layout.group.current?.setLayout(Object.fromEntries(previews.map(({ id }) => [id, equal])));
  }

  return (
    <section className="preview-grid">
      {layout.hidden.length > 0 && (
        <div className="preview-grid__hidden">
          <span className="preview-grid__hidden-label">
            <BrowseOffIcon />
            {`已隐藏 ${layout.hidden.length} 个面板`}
          </span>
          {previews.map(({ id }, index) => layout.hidden.includes(id) && (
            <Button key={id} disabled={frozen} icon={<BrowseIcon />} size="small" theme="primary" variant="outline" onClick={() => layout.show(id)}>
              {`恢复面板 ${previewNumber(index + 1)}`}
            </Button>
          ))}
          {layout.hidden.length > 1 && <Button className="preview-grid__restore" disabled={frozen} size="small" theme="primary" onClick={layout.restore}>全部恢复</Button>}
        </div>
      )}
      <div ref={previewGrid} className="preview-grid__scroll">
        <div
          className="preview-grid__track"
          style={{ minWidth: previewTrackWidth }}
        >
          <Group className="preview-grid__group" disabled={frozen || narrowLayout} groupRef={layout.group} onLayoutChanged={layout.onLayoutChanged}>
            {previews.map(({ id }, index) => (
              <Fragment key={id}>
                {index > 0 && <Separator className="preview-grid__separator" disableDoubleClick title="拖动调整预览宽度，双击恢复等宽" onDoubleClick={frozen ? undefined : equalize} />}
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
