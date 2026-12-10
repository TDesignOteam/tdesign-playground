type Listener = (message: unknown) => void;

export class MessageBridge {
  private readonly listeners = new Set<Listener>();
  private closed = false;

  constructor(private readonly port: MessagePort) {
    port.addEventListener('message', this.receive);
    port.start();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.listeners.clear();
    this.port.removeEventListener('message', this.receive);
    this.port.close();
  }

  send(message: unknown) {
    if (!this.closed) this.port.postMessage(message);
  }

  subscribe(listener: Listener) {
    if (this.closed) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private readonly receive = ({ data }: MessageEvent<unknown>) => {
    for (const listener of this.listeners) listener(data);
  };
}
