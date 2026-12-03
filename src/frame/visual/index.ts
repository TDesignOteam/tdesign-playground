import { isVisualCommand } from '../../common/protocol';
import { capture } from './capture';
import { createHighlighter } from './highlight';

import type { MessageBridge } from '../../common/bridge';

export function connectVisuals(root: HTMLElement, bridge: MessageBridge) {
  let sampleId = 0;
  let elements: Element[] = [];
  let scrolled = false;
  const highlighter = createHighlighter();
  const onScroll = (event: Event) => {
    if (event.isTrusted) scrolled = true;
  };
  document.addEventListener('scroll', onScroll, true);
  const unsubscribe = bridge.subscribe((message) => {
    if (!isVisualCommand(message)) return;
    if (message.type === 'visual-sample') {
      let snapshot = null;
      if (!scrolled) {
        const result = capture(root);
        sampleId = message.id;
        elements = result.elements;
        snapshot = result.snapshot;
      }
      scrolled = false;
      bridge.send({ type: 'visual-snapshot', id: message.id, snapshot });
    } else if (message.id === 0 || message.id === sampleId) {
      highlighter.highlight(elements, message.marks);
    }
  });
  return () => {
    unsubscribe();
    document.removeEventListener('scroll', onScroll, true);
    highlighter.dispose();
  };
}
