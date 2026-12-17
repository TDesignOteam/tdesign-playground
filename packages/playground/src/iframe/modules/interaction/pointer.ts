// 仅监听回放派发的事件，直接使用目标面板换算后的坐标。标记放在快照采集的 body 之外。
export function showReplayPointer() {
  const marker = document.createElement('div');
  marker.setAttribute('aria-hidden', 'true');
  marker.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:14px;height:14px;border:2px solid white;border-radius:50%;background:#0052d9;box-shadow:0 0 0 5px #0052d940;transform:translate(-50%,-50%)';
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
