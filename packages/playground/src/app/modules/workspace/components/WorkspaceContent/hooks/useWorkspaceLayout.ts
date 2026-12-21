import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useGroupRef } from 'react-resizable-panels';

import { usePreviewMotion } from './usePreviewMotion';

const DEFAULT_PREVIEW_WIDTH = 320;
const MIN_PREVIEW_WIDTH = 280;
const SEPARATOR_WIDTH = 16;
const NARROW_VIEWPORT = '(max-width: 1020px)';

export function useWorkspaceLayout(previews: { id: number }[]) {
  const previewGrid = useRef<HTMLDivElement>(null);

  const [sourceMode, setSourceMode] = useState<'split' | 'hidden' | 'maximized'>('split');
  const sourceMaximized = sourceMode === 'maximized';
  const [narrowLayout, setNarrowLayout] = useState(() => matchMedia(NARROW_VIEWPORT).matches);
  const [gridWidth, setGridWidth] = useState(0);

  const group = useGroupRef();
  const saved = useRef<Record<string, number>>({});
  const [hidden, setHidden] = useState<number[]>([]);
  const [sourceWidth, setSourceWidth] = useState<number>();
  const visible = previews.filter(panel => !hidden.includes(panel.id));
  const previewMotion = usePreviewMotion(previewGrid, previews);

  // 窄屏至少能完整显示一个面板
  const previewWidth = Math.min(DEFAULT_PREVIEW_WIDTH, gridWidth || DEFAULT_PREVIEW_WIDTH);
  const previewTrackWidth = visible.length * previewWidth + (visible.length - 1) * SEPARATOR_WIDTH;
  // 桌面上将拖拽下限设在默认宽度以下，使轨道溢出时仍有调整空间
  const minPreviewWidth = narrowLayout ? 1 : Math.min(MIN_PREVIEW_WIDTH, Math.floor((gridWidth || previewTrackWidth) / previews.length) - SEPARATOR_WIDTH);

  useEffect(() => {
    const query = matchMedia(NARROW_VIEWPORT);
    const update = () => setNarrowLayout(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!sourceMaximized) return;

    function exit(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) setSourceMode('split');
    }

    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [sourceMaximized]);

  useLayoutEffect(() => {
    const grid = previewGrid.current;
    if (!grid) return;

    // 只测量内容高度，避免同步后的占位高度影响下一次测量。
    const rows = Array.from(grid.querySelectorAll<HTMLElement>('.version-select__dependencies'));
    const update = () => {
      setGridWidth(grid.clientWidth);
      const height = Math.max(0, ...rows.map(row => row.offsetWidth ? row.offsetHeight : 0));
      grid.style.setProperty('--dependency-height', height + 'px');
    };
    const observer = new ResizeObserver(update);
    observer.observe(grid);
    rows.forEach(row => observer.observe(row));
    update();
    return () => observer.disconnect();
  }, [previews]);

  function arrange(ids: number[]) {
    if (!ids.length || !group.current) return;

    if (!hidden.length) saved.current = group.current.getLayout();
    const size = (id: number) => ids.includes(id) ? saved.current[id] || 100 / previews.length : 0;
    const total = previews.reduce((sum, { id }) => sum + size(id), 0);
    group.current.setLayout(Object.fromEntries(previews.map(({ id }) => [id, size(id) * 100 / total])));
  }

  function restore() {
    if (sourceMaximized) setSourceMode('split');
    if (hidden.length) arrange(previews.map(panel => panel.id));
  }

  return {
    ...previewMotion,
    equalize() {
      restore();
      const equal = 100 / previews.length;
      group.current?.setLayout(Object.fromEntries(previews.map(({ id }) => [id, equal])));
    },
    group,
    hidden,
    lastVisibleId: visible.at(-1)?.id,
    restore,
    sourceWidth,
    setSourceWidth,
    hide: (id: number) => arrange(visible.filter(panel => panel.id !== id).map(panel => panel.id)),
    maximize: (id: number) => arrange([id]),
    show: (id: number) => arrange([...visible.map(panel => panel.id), id]),
    onLayoutChanged(sizes: Record<string, number>) {
      const next = previews.filter(({ id }) => sizes[id] === 0).map(panel => panel.id);
      if (next.join() !== hidden.join()) setHidden(next);
    },
    minPreviewWidth,
    previewGrid,
    sourceVisible: sourceMode !== 'hidden',
    sourceMaximized,
    toggleMaximizeSource: () => setSourceMode(sourceMaximized ? 'split' : 'maximized'),
    narrowLayout,
    previewTrackWidth,
    toggleSource: () => setSourceMode(sourceMode === 'split' ? 'hidden' : 'split'),
    revealPreview(id: number) {
      if (sourceMaximized || hidden.includes(id)) restore();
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
