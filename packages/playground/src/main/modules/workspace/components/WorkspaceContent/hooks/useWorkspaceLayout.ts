import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useGroupRef } from 'react-resizable-panels';

import { usePreviewMotion } from './usePreviewMotion';

import type { Layout } from 'react-resizable-panels';

const DEFAULT_PREVIEW_WIDTH = 320;
const MIN_PREVIEW_WIDTH = 280;
const SEPARATOR_WIDTH = 16;
const NARROW_VIEWPORT = '(max-width: 1020px)';

/**
 * 按可见面板计算预览组布局
 */
function previewLayout(previews: { id: number }[], ids: number[], saved: Layout, narrowLayout: boolean) {
  function size(id: number) {
    if (!ids.includes(id)) return 0;
    if (narrowLayout) return 1;
    return saved[id] || 100 / previews.length;
  }

  const total = previews.reduce((sum, { id }) => sum + size(id), 0);
  return Object.fromEntries(previews.map(({ id }) => [id, size(id) * 100 / total]));
}

export function useWorkspaceLayout(previews: { id: number }[]) {
  const group = useGroupRef();

  const previewGrid = useRef<HTMLDivElement>(null);
  const previewMotion = usePreviewMotion(previewGrid, previews.length);

  const [gridWidth, setGridWidth] = useState(0);
  const [narrowLayout, setNarrowLayout] = useState(() => matchMedia(NARROW_VIEWPORT).matches);

  const [sourceMode, setSourceMode] = useState<'split' | 'hidden' | 'maximized'>('split');
  const sourceMaximized = sourceMode === 'maximized';

  const [sourceWidth, setSourceWidth] = useState<number>();

  const panelCount = useRef(previews.length);
  const saved = useRef<Layout>({});

  const [arrangeSeq, setArrangeSeq] = useState(0);
  const [collapsing, setCollapsing] = useState<number[]>([]);
  const [hidden, setHidden] = useState<number[]>([]);

  const visible = previews.filter(panel => !hidden.includes(panel.id));
  const gaps = (visible.length - 1) * SEPARATOR_WIDTH;
  const defaultWidth = visible.length * Math.min(DEFAULT_PREVIEW_WIDTH, gridWidth || DEFAULT_PREVIEW_WIDTH) + gaps;

  // 窄屏无法并排容纳全部面板时，按可视区域的宽度分页
  const paged = narrowLayout && visible.length > 1 && gridWidth > 0 && gridWidth < defaultWidth;
  const previewTrackWidth = paged ? visible.length * gridWidth + gaps : defaultWidth;

  // 桌面上将拖拽下限设在默认宽度以下，使轨道溢出时仍有调整空间
  const minPreviewWidth = narrowLayout ? 1 : Math.min(MIN_PREVIEW_WIDTH, Math.floor((gridWidth || previewTrackWidth) / previews.length) - SEPARATOR_WIDTH);

  const pendingArrange = useRef<{
    hidden: number[];
    ids: number[];
  } | undefined>(undefined);
  const pendingEqualize = useRef(false);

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

    // 只测量内容高度，避免同步后的占位高度影响下一次测量
    const rows = Array.from(grid.querySelectorAll<HTMLElement>('[data-preview-dependencies]'));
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

  useLayoutEffect(() => {
    const exists = (id: number) => previews.some(panel => panel.id === id);

    setHidden((current) => {
      const next = current.filter(exists);
      return next.length === current.length ? current : next;
    });
    setCollapsing((current) => {
      const next = current.filter(exists);
      return next.length === current.length ? current : next;
    });
  }, [previews]);

  // 先放开零宽度约束，再收起或恢复面板
  useEffect(() => {
    const pending = pendingArrange.current;
    if (!pending || !group.current) return;

    const frame = requestAnimationFrame(() => {
      if (!group.current) return;

      pendingArrange.current = undefined;
      group.current.setLayout(previewLayout(previews, pending.ids, saved.current, narrowLayout));

      if (pendingEqualize.current) {
        pendingEqualize.current = false;
        const equal = 100 / previews.length;
        group.current.setLayout(Object.fromEntries(previews.map(({ id }) => [id, equal])));
      }

      setHidden(pending.hidden);
      setCollapsing([]);
      previewMotion.scheduleLayout();
    });
    return () => cancelAnimationFrame(frame);
  }, [arrangeSeq, collapsing, group, narrowLayout, previewMotion, previews]);

  function writeLayout(ids: number[], nextHidden: number[]) {
    if (!group.current) return;

    group.current.setLayout(previewLayout(previews, ids, saved.current, narrowLayout));

    if (pendingEqualize.current) {
      pendingEqualize.current = false;
      const equal = 100 / previews.length;
      group.current.setLayout(Object.fromEntries(previews.map(({ id }) => [id, equal])));
    }

    setHidden(nextHidden);
    setCollapsing([]);
    previewMotion.scheduleLayout();
  }

  function arrange(ids: number[]) {
    if (!ids.length || !group.current) return;

    if (!sourceMaximized) previewMotion.captureLayout(true);
    if (!hidden.length) saved.current = group.current.getLayout();

    const nextHidden = previews.filter(panel => !ids.includes(panel.id)).map(panel => panel.id);
    const hiding = nextHidden.some(id => !hidden.includes(id));
    const restoring = hidden.some(id => !nextHidden.includes(id));

    // 可见集合未变时直接写回布局，避免增删面板后的拖拽被异步回写覆盖
    if (!hiding && !restoring) {
      writeLayout(ids, nextHidden);
      return;
    }

    pendingArrange.current = {
      hidden: nextHidden,
      ids,
    };

    // 收起前先放开零宽度约束，恢复前先解除隐藏锁定并保持零宽度约束
    if (hiding) {
      setCollapsing(nextHidden);
    } else {
      setCollapsing(hidden);
      setHidden(nextHidden);
    }

    setArrangeSeq(seq => seq + 1);
  }

  function restore() {
    if (sourceMaximized) setSourceMode('split');
    if (hidden.length) arrange(previews.map(panel => panel.id));
  }

  return {
    ...previewMotion,
    collapsing,
    group,
    hidden,
    lastVisibleId: visible.at(-1)?.id,
    minPreviewWidth,
    narrowLayout,
    paged,
    previewGrid,
    previewTrackWidth,
    sourceMaximized,
    sourceVisible: sourceMode !== 'hidden',
    sourceWidth,

    equalize() {
      if (hidden.length) {
        pendingEqualize.current = true;
        arrange(previews.map(panel => panel.id));
        return;
      }

      if (!sourceMaximized) previewMotion.captureLayout();
      restore();
      const equal = 100 / previews.length;
      group.current?.setLayout(Object.fromEntries(previews.map(({ id }) => [id, equal])));
    },

    hide: (id: number) => arrange(visible.filter(panel => panel.id !== id).map(panel => panel.id)),
    maximize: (id: number) => arrange([id]),

    onLayoutChanged(sizes: Layout) {
      if (Object.keys(sizes).length !== previews.length) return;

      const changed = panelCount.current !== previews.length;
      panelCount.current = previews.length;
      // 面板组会按编号组合恢复历史宽度，增删时以当前可见列表为准
      if (changed) arrange(visible.map(panel => panel.id));
    },

    restore,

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

    setSourceWidth,
    show: (id: number) => arrange([...visible.map(panel => panel.id), id]),
    toggleMaximizeSource: () => setSourceMode(sourceMaximized ? 'split' : 'maximized'),
    toggleSource: () => setSourceMode(sourceMode === 'split' ? 'hidden' : 'split'),
  };
}
