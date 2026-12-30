import { isVisualCommand } from '@playground/common/protocol';
import { exampleClassNames } from '@playground/iframe/modules/interaction/styles';

import { capture } from './capture';
import { PreviewHighlighter } from './highlight';

import type { MessageBridge } from '@playground/common/bridge';

type Sample = {
  elements: Element[];
  id: number;
};

// 输入时已收到 input，失焦时的 change 会误清刚完成的对比
const EDIT_EVENTS = ['input', 'click', 'keydown', 'pointerdown', 'focusout'];

const WATCH_OPTIONS = {
  attributeOldValue: true,
  attributes: true,
  characterData: true,
  childList: true,
  subtree: true,
};

export class VisualSession {
  private readonly changes = new MutationObserver((records) => {
    // 仅镜像类名变更时，无需重新采样
    if (records.every((record) => {
      if (record.attributeName !== 'class' || !(record.target instanceof Element)) return false;

      const previous = exampleClassNames(record.oldValue ?? '').join(' ');
      const current = exampleClassNames(record.target.getAttribute('class') ?? '').join(' ');
      return previous === current;
    })) return;

    // 结果展示时立即失效，采样中持续更新的内容只在停止变化后通知一次
    if (this.displayed || records.some(record => record.target === document.documentElement)) {
      return this.invalidate();
    }

    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(this.invalidate, 360);
  });

  private readonly highlighter = new PreviewHighlighter();
  private readonly unsubscribe: () => void;
  private deferred?: AbortController;
  private displayed?: Sample;
  private sampled?: Sample;
  private scrolled = false;
  private settleTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly root: HTMLElement, private readonly canvas: HTMLElement, private readonly bridge: MessageBridge) {
    for (const type of EDIT_EVENTS) {
      document.addEventListener(type, this.edited, true);
    }

    // 媒体查询可以只改变计算样式，不产生 DOM 变更
    window.addEventListener('resize', this.edited);
    document.addEventListener('scroll', this.onScroll, true);
    this.unsubscribe = bridge.subscribe(this.receive);
  }

  dispose() {
    this.stopWatching();
    this.unsubscribe();
    for (const type of EDIT_EVENTS) {
      document.removeEventListener(type, this.edited, true);
    }

    window.removeEventListener('resize', this.edited);
    document.removeEventListener('scroll', this.onScroll, true);
    this.highlighter.dispose();
  }

  private readonly edited = (event: Event) => {
    // 空白点击只在示例实际变化或控件失焦时重新采样
    if ((event.type === 'click' || event.type === 'pointerdown') && event.target instanceof Element && event.target.contains(this.root)) {
      return;
    }

    if (event.isTrusted || event.type === 'focusout') this.bridge.send({ type: 'visual-dirty' });
  };

  private readonly invalidate = () => {
    this.stopWatching();
    this.bridge.send({ type: 'visual-dirty' });
  };

  private readonly onScroll = (event: Event) => {
    if (event.isTrusted) this.scrolled = true;
  };

  private readonly receive = (message: unknown) => {
    if (!isVisualCommand(message)) return;

    if (message.type === 'visual-sample') {
      let snapshot = null;

      if (!this.scrolled) {
        const result = capture(this.root, this.canvas);
        this.watchInteractions(result);
        this.watchChanges();
        this.sampled = {
          elements: result.elements,
          id: message.id,
        };
        snapshot = result.snapshot;
      }

      this.scrolled = false;
      this.bridge.send({
        id: message.id,
        snapshot,
        type: 'visual-snapshot',
      });
      return;
    }

    if (message.id === 0) {
      this.stopWatching(message.watch);
      this.displayed = undefined;
      this.sampled = undefined;
      this.highlighter.highlight([], [], message.side);
      if (message.watch) this.watchChanges();
      return;
    }

    // 后台采样与当前可定位的差异使用各自的节点引用
    const sample = this.sampled?.id === message.id ? this.sampled : this.displayed;
    if (!sample || sample.id !== message.id) return;

    this.stopWatching(true);
    this.displayed = sample;
    this.highlighter.highlight(sample.elements, message.marks, message.side, message.focus);
    this.watchChanges();
  };

  private stopWatching(keepInteractions = false) {
    if (!keepInteractions) this.deferred?.abort();
    clearTimeout(this.settleTimer);
    this.changes.disconnect();
  }

  private watchChanges() {
    this.changes.observe(document.body, WATCH_OPTIONS);
    this.changes.observe(document.documentElement, { attributeFilter: ['theme-mode'] });
  }

  private watchInteractions({ hoverRegion, transitions }: ReturnType<typeof capture>) {
    this.deferred?.abort();
    if (!hoverRegion && !transitions.length) return;

    // 仅在本轮跳过的悬停区域或过渡结束时补采，避免追踪每次指针移动
    this.deferred = new AbortController();
    const options = { signal: this.deferred.signal };
    hoverRegion?.addEventListener('mouseleave', this.invalidate, options);
    for (const transition of transitions) {
      transition.addEventListener('finish', this.invalidate, options);
      transition.addEventListener('cancel', this.invalidate, options);
    }
  }
}
