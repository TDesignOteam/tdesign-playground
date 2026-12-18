import type { PlaybackState } from '@common/protocol';

// 标记放在画面采样区域之外，避免提示成为差异
function showReplayPointer() {
  const marker = document.createElement('div');
  marker.inert = true;
  marker.className = 'playground-replay-pointer';
  const events = ['mouseover', 'mousemove', 'mousedown', 'mouseup', 'click'];

  function move(event: Event) {
    if (!(event instanceof MouseEvent) || event.isTrusted) return;

    marker.style.left = event.clientX + 'px';
    marker.style.top = event.clientY + 'px';
    if (!marker.isConnected) document.documentElement.append(marker);
    if (event.type === 'click' || event.type === 'mousedown') {
      marker.animate([{ boxShadow: '0 0 0 1px #0052d9' }, { boxShadow: '0 0 0 18px #0052d900' }], 450);
    }
  }

  for (const type of events) {
    window.addEventListener(type, move, true);
  }
  return () => {
    for (const type of events) {
      window.removeEventListener(type, move, true);
    }

    marker.remove();
  };
}

export class ReplayIndicators {
  private box?: HTMLElement;
  private hidePointer?: () => void;
  private playing = false;
  private timer?: ReturnType<typeof setTimeout>;

  reset(state: PlaybackState) {
    this.playing = state === 'playing';
    this.hidePointer?.();
    this.hidePointer = this.playing ? showReplayPointer() : undefined;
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
