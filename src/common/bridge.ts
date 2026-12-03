export interface MessageBridge {
  close: () => void;
  send: (message: unknown) => void;
  subscribe: (receive: (message: unknown) => void) => () => void;
}

export function createBridge(port: MessagePort): MessageBridge {
  const listeners = new Set<(message: unknown) => void>();
  let closed = false;
  const receive = ({ data }: MessageEvent<unknown>) => {
    for (const listener of listeners) listener(data);
  };
  port.addEventListener('message', receive);
  port.start();
  return {
    send(message) {
      if (!closed) port.postMessage(message);
    },
    subscribe(listener) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      if (closed) return;
      closed = true;
      listeners.clear();
      port.removeEventListener('message', receive);
      port.close();
    },
  };
}
