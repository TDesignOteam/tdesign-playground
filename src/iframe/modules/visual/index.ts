import { isVisualCommand } from '@common/protocol';

import { capture } from './capture';
import { PreviewHighlighter } from './highlight';

import type { MessageBridge } from '@common/bridge';

// 输入时已收到 input，失焦时的 change 会误清刚完成的对比
const EDIT_EVENTS = ['input', 'click', 'keydown', 'pointerdown'];

export class VisualSession {
  private readonly highlighter = new PreviewHighlighter();
  private readonly unsubscribe: () => void;
  private elements: Element[] = [];
  private sampleId = 0;
  private scrolled = false;

  constructor(private readonly root: HTMLElement, private readonly canvas: HTMLElement, private readonly bridge: MessageBridge) {
    for (const type of EDIT_EVENTS) {
      document.addEventListener(type, this.edited, true);
    }

    document.addEventListener('scroll', this.onScroll, true);
    this.unsubscribe = bridge.subscribe(this.receive);
  }

  dispose() {
    this.unsubscribe();
    for (const type of EDIT_EVENTS) {
      document.removeEventListener(type, this.edited, true);
    }

    document.removeEventListener('scroll', this.onScroll, true);
    this.highlighter.dispose();
  }

  private readonly edited = (event: Event) => {
    if (event.isTrusted) this.bridge.send({ type: 'visual-dirty' });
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
        this.sampleId = message.id;
        this.elements = result.elements;
        snapshot = result.snapshot;
      }

      this.scrolled = false;
      this.bridge.send({ type: 'visual-snapshot', id: message.id, snapshot });
    } else if (message.id === 0 || message.id === this.sampleId) {
      this.highlighter.highlight(this.elements, message.marks, message.side, message.focus);
    }
  };
}
