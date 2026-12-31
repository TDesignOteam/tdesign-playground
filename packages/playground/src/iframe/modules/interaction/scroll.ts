/**
 * 为当前帧的原生滚动事件预留处理时间
 */
export function waitForScroll(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function finish() {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    }

    const frame = requestAnimationFrame(finish);
    // 屏幕外的预览可能暂停渲染，限制等待时间以免阻塞录制或回放
    const timeout = setTimeout(finish, 100);
    signal.addEventListener('abort', finish, { once: true });
  });
}
