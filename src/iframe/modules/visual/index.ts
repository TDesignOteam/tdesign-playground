import { isVisualCommand } from '../../../common/protocol';
import { capture } from './capture';
import { PreviewHighlighter } from './highlight';

import type { MessageBridge } from '../../../common/bridge';

export class VisualSession {
  private readonly highlighter = new PreviewHighlighter();
  private readonly unsubscribe: () => void;
  private elements: Element[] = [];
  private sampleId = 0;
  private scrolled = false;

  constructor(private readonly root: HTMLElement, private readonly canvas: HTMLElement, private readonly bridge: MessageBridge) {
    document.addEventListener('scroll', this.onScroll, true);
    this.unsubscribe = bridge.subscribe(this.receive);
  }

  dispose() {
    this.unsubscribe();
    document.removeEventListener('scroll', this.onScroll, true);
    this.highlighter.dispose();
  }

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
      this.highlighter.highlight(this.elements, message.marks);
    }
  };
}
