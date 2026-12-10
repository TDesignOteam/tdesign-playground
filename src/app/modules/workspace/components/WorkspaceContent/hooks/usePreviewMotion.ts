import { useEffect, useLayoutEffect, useRef } from 'react';

import type { RefObject } from 'react';

const MOTION = { duration: 280, easing: 'ease-out' };
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function measureLayout(grid: HTMLElement) {
  const layout = new Map<HTMLElement, DOMRect>();

  for (const element of grid.querySelectorAll<HTMLElement>('[data-preview-id], [data-separator]')) {
    const item = element.hasAttribute('data-separator') ? element : element.parentElement;
    if (item) layout.set(item, item.getBoundingClientRect());
  }
  return layout;
}

export function usePreviewMotion(gridRef: RefObject<HTMLDivElement>, previews: { id: number }[]) {
  const previousLayout = useRef<Map<HTMLElement, DOMRect>>();
  const addedPreviews = useRef(new Set<number>());
  const moving = useRef<Animation[]>([]);
  const leaving = useRef(new Map<HTMLElement, Animation>());

  const layoutKey = previews.map(({ id }) => id).join(',');

  function captureLayout() {
    const grid = gridRef.current;
    if (!grid || previousLayout.current || matchMedia(REDUCED_MOTION).matches) return;

    previousLayout.current = measureLayout(grid);
  }

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || (!previousLayout.current && !addedPreviews.current.size)) return;

    // 等待面板组完成尺寸分配，再读取最终位置并开始滚动
    const frame = requestAnimationFrame(() => {
      const before = previousLayout.current;
      const added = addedPreviews.current;
      previousLayout.current = undefined;
      addedPreviews.current = new Set();
      const reduced = matchMedia(REDUCED_MOTION).matches;

      for (const animation of moving.current) {
        animation.cancel();
      }

      moving.current = [];

      const scrollEnd = added.size ? grid.scrollWidth - grid.clientWidth : 0;
      const revealAdded = scrollEnd > 0 && scrollEnd > grid.scrollLeft;

      if (!reduced) {
        const newSeparators: HTMLElement[] = [];
        let trailingOffset = 0;

        for (const [item, last] of measureLayout(grid)) {
          const first = before?.get(item);
          const separator = item.hasAttribute('data-separator');

          if (!first) {
            if (separator) newSeparators.push(item);
            continue;
          }

          if (!last.width) continue;

          const offset = first.left - last.left;
          if (!separator) trailingOffset = first.right - last.right;
          const widthChanged = Math.abs(first.width - last.width) > 0.5;
          if (!widthChanged && Math.abs(offset) <= 0.5) continue;

          const start = { transform: `translateX(${offset}px)` };
          const end = { transform: 'none' };
          // 动画期间解除内层容器的宽度限制，使预览内容随实际宽度重排
          const sizing = { flexGrow: 0, flexShrink: 0, maxWidth: 'none' };
          const keyframes = widthChanged
            ? [{ ...start, ...sizing, width: `${first.width}px` }, { ...end, ...sizing, width: `${last.width}px` }]
            : [start, end];

          moving.current.push(item.animate(keyframes, MOTION));
        }

        // 新面板和分隔线沿着原有面板的右侧边界进入
        const entryOffset = Math.abs(trailingOffset) > 0.5 ? trailingOffset : 16;
        const entry = [
          { opacity: 0, transform: `translateX(${entryOffset}px)` },
          { opacity: 1, transform: 'none' },
        ];

        if (added.size) {
          for (const separator of newSeparators) {
            moving.current.push(separator.animate(entry, MOTION));
          }
        }

        for (const id of added) {
          grid.querySelector<HTMLElement>(`[data-preview-id="${id}"]`)?.animate(entry, MOTION);
        }
      }

      if (revealAdded) grid.scrollTo({ left: scrollEnd, behavior: reduced ? 'instant' : 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [gridRef, layoutKey]);

  useEffect(() => {
    const departures = leaving.current;

    return () => {
      for (const animation of moving.current) {
        animation.cancel();
      }

      for (const animation of departures.values()) {
        animation.cancel();
      }
    };
  }, []);

  return {
    captureLayout,
    revealAddedPreview(id: number) {
      addedPreviews.current.add(id);
    },
    dismissPreview(id: number, remove: () => void) {
      if (previews.length - leaving.current.size <= 1) return;

      const card = gridRef.current?.querySelector<HTMLElement>(`[data-preview-id="${id}"]`);
      if (card && leaving.current.has(card)) return;

      if (!card || matchMedia(REDUCED_MOTION).matches) {
        remove();
        return;
      }

      card.inert = true;
      const { opacity, transform } = getComputedStyle(card);
      const animation = card.animate([
        { opacity, transform },
        { opacity: 0, transform: 'translateX(16px)' },
      ], { duration: 160, easing: 'ease-in', fill: 'forwards' });

      leaving.current.set(card, animation);
      animation.onfinish = () => {
        leaving.current.delete(card);
        captureLayout();
        remove();
      };
    },
  };
}
