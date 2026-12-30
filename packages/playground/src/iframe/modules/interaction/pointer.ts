import { POINTER_INTERVAL, POINTER_SCALE } from '@playground/common/protocol';

import type { PlaybackState } from '@playground/common/protocol';

// 标记放在画面采样区域之外，避免提示成为差异
function createPointer(playing: boolean) {
  const marker = document.createElement('div');
  marker.inert = true;
  marker.className = 'playground-replay-pointer';
  let timer: ReturnType<typeof setTimeout>;

  function place(x: number, y: number, smooth: boolean) {
    clearTimeout(timer);
    marker.style.transition = smooth && marker.isConnected ? `translate ${POINTER_INTERVAL}ms linear` : 'none';
    marker.style.translate = `${x}px ${y}px`;
    if (!marker.isConnected) document.documentElement.append(marker);
    timer = setTimeout(() => marker.remove(), 900);
  }

  function move(event: Event) {
    if (!(event instanceof MouseEvent) || event.isTrusted) return;

    place(event.clientX, event.clientY, false);
    if (event.type === 'click' || event.type === 'mousedown') {
      marker.animate([{ boxShadow: '0 0 0 1px #0052d9' }, { boxShadow: '0 0 0 18px #0052d900' }], 450);
    }
  }

  const events = ['mouseover', 'mousemove', 'mousedown', 'mouseup', 'click'];

  for (const type of events) {
    window.addEventListener(type, move, true);
  }
  return {
    dispose() {
      clearTimeout(timer);
      for (const type of events) {
        window.removeEventListener(type, move, true);
      }

      marker.remove();
    },

    hide: () => marker.remove(),

    move(x: number, y: number) {
      place(x, y, playing);
    },
  };
}

export class ReplayIndicators {
  private box?: HTMLElement;
  private playing = false;
  private pointer?: ReturnType<typeof createPointer>;
  private timer?: ReturnType<typeof setTimeout>;

  hidePointer() {
    this.pointer?.hide();
  }

  move(x: number, y: number, rect?: DOMRect) {
    this.pointer?.move(
      (rect?.left ?? 0) + x / POINTER_SCALE * (rect?.width || innerWidth),
      (rect?.top ?? 0) + y / POINTER_SCALE * (rect?.height || innerHeight),
    );
  }

  reset(state: PlaybackState, following: boolean) {
    this.playing = state === 'playing';
    this.pointer?.dispose();
    this.pointer = following ? createPointer(this.playing) : undefined;
    // 正常结束时保留最后一次选择提示，手动停止、重录和销毁时立即清除
    if (state !== 'completed') this.clearSelection();
  }

  selection(select: HTMLSelectElement) {
    if (!this.playing) return;
    return Array.from(select.selectedOptions, option => option.label).join('、') || '未选择';
  }

  showSelection(select: HTMLSelectElement, before?: string) {
    // 原生输入和变更事件通常成对出现，只提示实际变化
    const after = this.selection(select);
    if (!before || !after || before === after) return;

    this.clearSelection();
    const rect = select.getBoundingClientRect();
    const box = document.createElement('div');
    box.inert = true;
    box.className = 'playground-replay-select';
    box.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
    const label = document.createElement('span');
    label.textContent = `${before} → ${after}`;
    label.style[rect.top >= 38 ? 'bottom' : 'top'] = 'calc(100% + 8px)';
    box.append(label);
    document.documentElement.append(box);
    const width = label.offsetWidth;
    label.style.left = Math.max(8 - rect.left, Math.min((rect.width - width) / 2, innerWidth - rect.left - width - 8)) + 'px';

    this.box = box;
    this.timer = setTimeout(() => this.clearSelection(), 1100);
  }

  private clearSelection() {
    clearTimeout(this.timer);
    this.box?.remove();
    this.box = undefined;
  }
}
