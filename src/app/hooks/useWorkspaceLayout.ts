import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { usePreviewMotion } from './usePreviewMotion';

export function useWorkspaceLayout(previews: { id: number }[], versionsReady: boolean) {
  const previewGrid = useRef<HTMLDivElement>(null);
  const [sourceVisible, setSourceVisible] = useState(true);
  const [narrowLayout, setNarrowLayout] = useState(() => window.matchMedia('(max-width: 1020px)').matches);
  const [previewViewportWidth, setPreviewViewportWidth] = useState(0);
  const previewMotion = usePreviewMotion(previewGrid, previews);

  const previewCount = previews.length;
  const previewGap = 16;
  const defaultPanelWidth = Math.max(360, (previewViewportWidth - previewGap) / 2);
  const previewTrackWidth = previewCount * (previewCount > 2 ? defaultPanelWidth : 360)
    + (previewCount - 1) * previewGap;

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1020px)');
    const update = () => setNarrowLayout(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    const grid = previewGrid.current;
    if (!grid) return;
    const observer = new ResizeObserver(() => setPreviewViewportWidth(grid.clientWidth));
    observer.observe(grid);
    setPreviewViewportWidth(grid.clientWidth);
    return () => observer.disconnect();
  }, [versionsReady]);

  return {
    ...previewMotion,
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
      if (panel.left < track.left) grid.scrollLeft += panel.left - track.left;
      else if (panel.right > track.right) grid.scrollLeft += panel.right - track.right;
    },
  };
}
