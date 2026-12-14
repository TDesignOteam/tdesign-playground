import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { usePreviewMotion } from './usePreviewMotion';

const DEFAULT_PREVIEW_WIDTH = 320;
const MIN_PREVIEW_WIDTH = 280;
const SEPARATOR_WIDTH = 16;
const NARROW_VIEWPORT = '(max-width: 1020px)';

export function useWorkspaceLayout(previews: { id: number }[], ready: boolean) {
  const previewGrid = useRef<HTMLDivElement>(null);

  const [sourceVisible, setSourceVisible] = useState(true);
  const [narrowLayout, setNarrowLayout] = useState(() => matchMedia(NARROW_VIEWPORT).matches);
  const [gridWidth, setGridWidth] = useState(0);

  const previewMotion = usePreviewMotion(previewGrid, previews);

  // 窄屏至少能完整显示一个面板
  const previewWidth = Math.min(DEFAULT_PREVIEW_WIDTH, gridWidth || DEFAULT_PREVIEW_WIDTH);
  const previewTrackWidth = previews.length * previewWidth + (previews.length - 1) * SEPARATOR_WIDTH;
  // 桌面上将拖拽下限设在默认宽度以下，使轨道溢出时仍有调整空间
  const minPreviewWidth = narrowLayout ? previewWidth : MIN_PREVIEW_WIDTH;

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
    minPreviewWidth,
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
