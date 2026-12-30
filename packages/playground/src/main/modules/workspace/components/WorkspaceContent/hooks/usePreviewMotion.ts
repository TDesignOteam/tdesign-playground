import { useEffect, useRef } from 'react';

import type { RefObject } from 'react';

type MeasuredLayout = ReturnType<typeof measureLayout>;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const ENTRY_OFFSET = 16;

function motionTiming(grid: HTMLElement) {
  const style = getComputedStyle(grid);

  return {
    duration: Number.parseFloat(style.getPropertyValue('--workspace-motion-duration')),
    easing: style.getPropertyValue('--workspace-motion-easing').trim(),
  };
}

function measureLayout(grid: HTMLElement) {
  return new Map(Array.from(grid.querySelectorAll<HTMLElement>('.preview-grid__panel, .preview-grid__separator'), item => [
    item,
    {
      box: item.getBoundingClientRect(),
      opacity: getComputedStyle(item).opacity,
    },
  ] as const));
}

export function usePreviewMotion(gridRef: RefObject<HTMLDivElement | null>, panelCount: number) {
  const addedPreviews = useRef(new Set<number>());
  const frame = useRef(0);
  const leaving = useRef(new Map<HTMLElement, Animation>());
  const moving = useRef<Animation[]>([]);
  const previousLayout = useRef<MeasuredLayout | undefined>(undefined);

  useEffect(() => {
    const departures = leaving.current;

    return () => {
      cancelAnimationFrame(frame.current);
      for (const animation of moving.current) {
        animation.cancel();
      }

      for (const animation of departures.values()) {
        animation.cancel();
      }
    };
  }, []);

  function animateLayout() {
    frame.current = 0;
    const before = previousLayout.current;
    const added = addedPreviews.current;
    previousLayout.current = undefined;
    addedPreviews.current = new Set();

    const grid = gridRef.current;
    if (!grid) return;

    for (const animation of moving.current) {
      animation.cancel();
    }

    moving.current = [];

    const reduced = matchMedia(REDUCED_MOTION).matches;

    if (!reduced && (before || added.size)) {
      const timing = motionTiming(grid);
      const newSeparators: HTMLElement[] = [];
      let trailingOffset = 0;

      for (const [item, last] of measureLayout(grid)) {
        const first = before?.get(item);
        const separator = item.classList.contains('preview-grid__separator');

        if (!first) {
          if (separator) newSeparators.push(item);
          continue;
        }

        if (!first.box.width && !last.box.width) continue;

        const x = first.box.left - last.box.left;
        const y = first.box.top - last.box.top;
        if (!separator && last.box.width) trailingOffset = first.box.right - last.box.right;

        const widthChanged = Math.abs(first.box.width - last.box.width) > 0.5;
        const heightChanged = Math.abs(first.box.height - last.box.height) > 0.5;

        const fromOpacity = first.box.width ? first.opacity : '0';
        const toOpacity = last.box.width ? last.opacity : '0';

        if (!widthChanged && !heightChanged && Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5 && fromOpacity === toOpacity) {
          continue;
        }

        // 动画内层宽高，保留外层面板组已分配的尺寸
        const sizing = {
          flexGrow: 0,
          flexShrink: 0,
          maxHeight: 'none',
          maxWidth: 'none',
        };
        const start = {
          ...sizing,
          opacity: fromOpacity,
          transform: `translate(${x}px, ${y}px)`,
        };
        const end = {
          ...sizing,
          opacity: toOpacity,
          transform: 'none',
        };
        const keyframes = [
          {
            ...start,
            height: `${first.box.height}px`,
            width: `${first.box.width}px`,
          },
          {
            ...end,
            height: `${last.box.height}px`,
            width: `${last.box.width}px`,
          },
        ];

        moving.current.push(item.animate(keyframes, timing));
      }

      // 新分隔条与面板从相邻位置进入
      const offset = Math.abs(trailingOffset) > 0.5 ? trailingOffset : ENTRY_OFFSET;
      const entry = [
        {
          opacity: 0,
          transform: `translateX(${offset}px)`,
        },
        {
          opacity: 1,
          transform: 'none',
        },
      ];

      for (const separator of newSeparators) {
        moving.current.push(separator.animate(entry, timing));
      }

      for (const id of added) {
        const card = grid.querySelector<HTMLElement>(`[data-preview-id="${id}"]`);
        if (card) moving.current.push(card.animate(entry, timing));
      }
    }

    if (added.size && grid.scrollWidth - grid.clientWidth > grid.scrollLeft) {
      grid.scrollTo({
        behavior: reduced ? 'instant' : 'smooth',
        left: grid.scrollWidth - grid.clientWidth,
      });
    }
  }

  function scheduleLayout() {
    frame.current ||= requestAnimationFrame(animateLayout);
  }

  function captureLayout(defer = false) {
    const grid = gridRef.current;
    if (!grid || previousLayout.current || matchMedia(REDUCED_MOTION).matches) return;

    previousLayout.current = measureLayout(grid);
    if (!defer) scheduleLayout();
  }

  return {
    captureLayout,

    dismissPreview(id: number, remove: () => void) {
      if (panelCount - leaving.current.size <= 1) return;

      const grid = gridRef.current;
      const card = grid?.querySelector<HTMLElement>(`[data-preview-id="${id}"]`);
      if (card && leaving.current.has(card)) return;

      if (!grid || !card || !card.offsetWidth || matchMedia(REDUCED_MOTION).matches) {
        captureLayout();
        remove();
        return;
      }

      card.inert = true;
      const { opacity, transform } = getComputedStyle(card);
      const timing = motionTiming(grid);
      const animation = card.animate([
        {
          opacity,
          transform,
        },
        {
          opacity: 0,
          transform: `translateX(${ENTRY_OFFSET}px)`,
        },
      ], {
        ...timing,
        duration: timing.duration / 2,
        fill: 'forwards',
      });

      leaving.current.set(card, animation);
      animation.onfinish = () => {
        leaving.current.delete(card);
        captureLayout();
        remove();
        animation.cancel();
        card.inert = false;
      };
    },

    revealAddedPreview(id: number) {
      addedPreviews.current.add(id);
      scheduleLayout();
    },

    scheduleLayout,
  };
}
