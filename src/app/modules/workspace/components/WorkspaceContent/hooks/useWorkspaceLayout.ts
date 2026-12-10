import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { usePreviewMotion } from './usePreviewMotion';

const MIN_PREVIEW_WIDTH = 360;
const SEPARATOR_WIDTH = 16;
const NARROW_VIEWPORT = '(max-width: 1020px)';

export function useWorkspaceLayout(previews: { id: number }[], ready: boolean) {
  const previewGrid = useRef<HTMLDivElement>(null);

  const [sourceVisible, setSourceVisible] = useState(true);
  const [narrowLayout, setNarrowLayout] = useState(() => matchMedia(NARROW_VIEWPORT).matches);
  const [gridWidth, setGridWidth] = useState(0);

  const previewMotion = usePreviewMotion(previewGrid, previews);

  const previewCount = previews.length;
  // 超过两个面板时按约两列排布并允许横向滚动，更少时保持最小宽度
  const panelWidth = previewCount > 2
    ? Math.max(MIN_PREVIEW_WIDTH, (gridWidth - SEPARATOR_WIDTH) / 2)
    : MIN_PREVIEW_WIDTH;
  const previewTrackWidth = previewCount * panelWidth + (previewCount - 1) * SEPARATOR_WIDTH;

  useEffect(() => {
    const query = matchMedia(NARROW_VIEWPORT);
    const update = () => setNarrowLayout(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    const grid = previewGrid.current;
    if (!grid) return;

    const observer = new ResizeObserver(() => setGridWidth(grid.clientWidth));
    observer.observe(grid);
    setGridWidth(grid.clientWidth);
    return () => observer.disconnect();
  }, [ready]);

  return {
    ...previewMotion,
    minPreviewWidth: MIN_PREVIEW_WIDTH,
    previewGrid,
    sourceVisible,
    narrowLayout,
    previewTrackWidth,
    toggleSource: () => setSourceVisible(visible => !visible),
    revealPreview(id: number) {
      const grid = previewGrid.current;
      const card = grid?.querySelector(`[data-preview-id="${id}"]`);
      if (!grid || !card) return;

      const track = grid.getBoundingClientRect();
      const panel = card.getBoundingClientRect();

      if (panel.left < track.left) {
        grid.scrollLeft += panel.left - track.left;
      } else if (panel.right > track.right) {
        grid.scrollLeft += panel.right - track.right;
      }
    },
  };
}
