/**
 * 确保预览中新请求的下一帧在时间戳推进后执行
 */
export function installAnimationFrames(provider: AnimationFrameProvider) {
  const request = provider.requestAnimationFrame.bind(provider);
  const cancel = provider.cancelAnimationFrame.bind(provider);
  const deferred = new Map<number, number>();
  let lastTime: number | undefined;

  provider.requestAnimationFrame = (callback) => {
    // 非函数参数由浏览器在注册时同步校验
    if (typeof callback !== 'function') return request(callback);

    const previous = lastTime;
    const handle = request(function run(time) {
      /* 多个预览同时渲染时，浏览器可能在同一时间戳内执行多轮回调。
         按注册时的时间戳判断，保留同批回调，避免下一帧的更新先于本帧的尺寸观察。 */
      if (time === previous) {
        deferred.set(handle, request(run));
        return;
      }

      deferred.delete(handle);
      lastTime = time;
      callback.call(provider, time);
    });
    return handle;
  };

  provider.cancelAnimationFrame = (handle) => {
    // 延期后仍可用首次注册返回的编号取消
    cancel(deferred.get(handle) ?? handle);
    deferred.delete(handle);
  };
}
