import { Fragment, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { BrowseOffIcon } from 'tdesign-icons-react';
import { Button } from 'tdesign-react';

import { previewNumber } from '../../utils';

import type { FC, ReactNode, RefObject } from 'react';
import type { GroupImperativeHandle } from 'react-resizable-panels';

import './index.less';

interface Props {
  frozen: boolean;
  layout: {
    collapsing: number[];
    group: RefObject<GroupImperativeHandle | null>;
    hidden: number[];
    lastVisibleId?: number;
    minPreviewWidth: number;
    narrowLayout: boolean;
    paged: boolean;
    previewGrid: RefObject<HTMLDivElement | null>;
    previewTrackWidth: number;
    equalize: () => void;
    onLayoutChanged: (sizes: Record<string, number>) => void;
    restore: () => void;
    revealPreview: (id: number) => void;
    show: (id: number) => void;
  };
  previews: { id: number }[];
  sectionRef: RefObject<HTMLElement | null>;
  children: (preview: {
    id: number;
    position: number;
  }) => ReactNode;
}

export const PreviewGrid: FC<Props> = ({ frozen, layout, previews, sectionRef, children }) => {
  const { minPreviewWidth, narrowLayout, previewGrid, previewTrackWidth } = layout;

  const [page, setPage] = useState(0);
  const visible = previews.filter(panel => !layout.hidden.includes(panel.id));
  const activeId = visible[Math.min(page, visible.length - 1)]?.id;

  return (
    <section
      ref={sectionRef}
      className="preview-grid"
    >
      {layout.hidden.length > 0 && (
        <div className="preview-grid__hidden">
          <span className="preview-grid__hidden-label">
            <BrowseOffIcon />
            {`已隐藏 ${layout.hidden.length} 个面板`}
          </span>
          <div className="preview-grid__hidden-actions">
            {previews.map(({ id }, index) => layout.hidden.includes(id) && (
              <Button
                key={id}
                disabled={frozen}
                size="small"
                variant="outline"
                onClick={() => layout.show(id)}
              >
                {`恢复面板 ${previewNumber(index + 1)}`}
              </Button>
            ))}
            {layout.hidden.length > 1 && (
              <Button
                disabled={frozen}
                size="small"
                variant="outline"
                onClick={layout.restore}
              >
                全部恢复
              </Button>
            )}
          </div>
        </div>
      )}
      {layout.paged && (
        <div className="preview-grid__pages">
          {previews.map(({ id }, index) => !layout.hidden.includes(id) && (
            <Button
              key={id}
              size="small"
              theme={activeId === id ? 'primary' : 'default'}
              variant={activeId === id ? 'base' : 'outline'}
              onClick={() => layout.revealPreview(id)}
            >
              {`面板 ${previewNumber(index + 1)}`}
            </Button>
          ))}
        </div>
      )}
      <div
        ref={previewGrid}
        className="preview-grid__scroll"
        onScroll={({ currentTarget }) => {
          if (!layout.paged) return;

          const { clientWidth, scrollLeft, scrollWidth } = currentTarget;
          const range = scrollWidth - clientWidth;
          setPage(range > 0 ? Math.round(scrollLeft / range * (visible.length - 1)) : 0);
        }}
      >
        <div
          className="preview-grid__track"
          style={{ minWidth: previewTrackWidth }}
        >
          <Group
            className="preview-grid__group"
            disabled={frozen || narrowLayout}
            groupRef={layout.group}
            onLayoutChanged={layout.onLayoutChanged}
          >
            {previews.map(({ id }, index) => {
              const hidden = layout.hidden.includes(id);
              const collapsing = layout.collapsing.includes(id);

              // 保留隐藏面板的 iframe，并在面板组成员变化时以零宽度初始化
              return (
                <Fragment key={id}>
                  <Panel
                    id={String(id)}
                    className="preview-grid__panel"
                    defaultSize={hidden ? 0 : undefined}
                    disabled={hidden}
                    minSize={hidden || collapsing ? 0 : minPreviewWidth}
                  >
                    {children({
                      id,
                      position: index + 1,
                    })}
                  </Panel>
                  {!hidden && id !== layout.lastVisibleId && (
                    <Separator
                      className="preview-grid__separator"
                      disableDoubleClick
                      title="拖动调整预览宽度，双击恢复等宽"
                      onDoubleClick={frozen ? undefined : layout.equalize}
                    />
                  )}
                </Fragment>
              );
            })}
          </Group>
        </div>
      </div>
    </section>
  );
};
