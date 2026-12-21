type Listener = (message: unknown) => void;

/**
 * 在父页面与预览 iframe 之间转发 MessagePort 通道
 */
export class MessageBridge {
  private readonly listeners = new Set<Listener>();
  private readonly post: (message: unknown) => void;

  private closed = false;

  constructor(private readonly port: MessagePort) {
    // 在加载示例前绑定原生方法，避免运行时代码通过修改原型接管端口
    this.post = port.postMessage.bind(port);
    port.addEventListener('message', this.receive);
    // 先启动端口，否则已排队的消息不会派发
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
    if (!this.closed) this.post(message);
  }

  subscribe(listener: Listener) {
    // 通道已关闭时返回空的取消函数，避免调用方区分状态
    if (this.closed) return () => {};

    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private readonly receive = ({ data }: MessageEvent<unknown>) => {
    for (const listener of this.listeners) {
      listener(data);
    }
  };
}
