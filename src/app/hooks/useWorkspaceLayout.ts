import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useWorkspaceLayout(previews: { id: number }[]) {
  const previewGrid = useRef<HTMLDivElement>(null);
  const addedPreviewId = useRef<number | null>(null);
  const [sourceVisible, setSourceVisible] = useState(true);
  const [narrowLayout, setNarrowLayout] = useState(() => window.matchMedia('(max-width: 1020px)').matches);
  const [previewViewportWidth, setPreviewViewportWidth] = useState(0);
  const [enteringPreviewId, setEnteringPreviewId] = useState<number | null>(null);

  const previewGap = 16;
  const defaultPanelWidth = Math.max(360, (previewViewportWidth - previewGap) / 2);
  const previewTrackWidth = previews.length * (previews.length > 2 ? defaultPanelWidth : 360)
    + (previews.length - 1) * previewGap;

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
  }, []);

  useLayoutEffect(() => {
    const grid = previewGrid.current;
    if (addedPreviewId.current !== null && grid) {
      grid.scrollTo({
        left: grid.scrollWidth,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
    addedPreviewId.current = null;
  }, [previews.length]);

  useEffect(() => {
    if (enteringPreviewId === null) return;
    const timer = window.setTimeout(() => setEnteringPreviewId(null), 420);
    return () => window.clearTimeout(timer);
  }, [enteringPreviewId]);

  return {
    previewGrid,
    sourceVisible,
    narrowLayout,
    enteringPreviewId,
    previewTrackWidth,
    toggleSource: () => setSourceVisible(visible => !visible),
    revealAddedPreview(id: number) {
      addedPreviewId.current = id;
      setEnteringPreviewId(id);
    },
    revealPreview(id: number) {
      const grid = previewGrid.current;
      const card = grid?.querySelector(`[data-preview-id="${id}"]`)?.closest('.version-card');
      if (!grid || !card) return;
      const track = grid.getBoundingClientRect();
      const panel = card.getBoundingClientRect();
      if (panel.left < track.left) grid.scrollLeft += panel.left - track.left;
      else if (panel.right > track.right) grid.scrollLeft += panel.right - track.right;
    },
  };
}
