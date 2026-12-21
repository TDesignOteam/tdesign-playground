import { isVisualCommand } from '@common/protocol';

import { capture } from './capture';
import { PreviewHighlighter } from './highlight';

import type { MessageBridge } from '@common/bridge';

// 输入时已收到 input，失焦时的 change 会误清刚完成的对比
const EDIT_EVENTS = ['input', 'click', 'keydown', 'pointerdown', 'focusout'];
const WATCH_OPTIONS = { subtree: true, childList: true, characterData: true, attributes: true };

export class VisualSession {
  private readonly changes = new MutationObserver((records) => {
    // 跟随面板镜像的悬停、焦点属性不代表示例内容变化
    if (records.every(record => record.attributeName?.startsWith('data-playground-'))) return;
    // 结果展示时立即失效，采样中持续更新的内容只在停止变化后通知一次
    if (this.hasResult) return this.invalidate();

    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(this.invalidate, 360);
  });

  private readonly highlighter = new PreviewHighlighter();
  private readonly unsubscribe: () => void;
  private elements: Element[] = [];
  private hasResult = false;
  private sampleId = 0;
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
    // 聚焦中的控件会跳过样式对比，原生或镜像焦点移走后都需要重新采样。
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
        this.changes.observe(document.body, WATCH_OPTIONS);
        this.sampleId = message.id;
        this.elements = result.elements;
        snapshot = result.snapshot;
      }

      this.scrolled = false;
      this.bridge.send({ type: 'visual-snapshot', id: message.id, snapshot });
    } else if (message.id === 0 || message.id === this.sampleId) {
      this.stopWatching();
      this.highlighter.highlight(this.elements, message.marks, message.side, message.focus);
      if (message.id) {
        this.hasResult = true;
        this.changes.observe(document.body, WATCH_OPTIONS);
      }
    }
  };

  private stopWatching() {
    this.hasResult = false;
    clearTimeout(this.settleTimer);
    this.changes.disconnect();
  }
}
