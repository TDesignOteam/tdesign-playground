export interface AssetEntry<T> {
  assets: T;
  expiresAt: number;
}

export function assetEntry<T>(assets: T, mutable: boolean): AssetEntry<T> {
  // PR 和 latest 可能随时更新，固定版本和提交保留七天
  const ttl = mutable ? 5 * 60_000 : 7 * 86_400_000;
  return { assets, expiresAt: Date.now() + ttl };
}

export function createAssetCache<T>(limit: number) {
  const entries = new Map<string, AssetEntry<T> & { refresh: number }>();
  const pending = new Map<string, { controller: AbortController; refresh: number; result: Promise<T>; users: number }>();

  return async (key: string, refresh: number, load: (signal: AbortSignal) => Promise<AssetEntry<T>>, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    const active = pending.get(key);
    let task = active;

    if (!task || task.controller.signal.aborted || refresh > task.refresh) {
      const cached = entries.get(key);

      if (cached && cached.refresh >= refresh && cached.expiresAt > Date.now()) {
        return cached.assets;
      }

      const controller = new AbortController();
      const result = (async () => {
        await active?.result.catch(() => {});
        controller.signal.throwIfAborted();
        const entry = await load(controller.signal);
        controller.signal.throwIfAborted();
        entries.delete(key);
        entries.set(key, { ...entry, refresh });
        const oldest = entries.keys().next().value;
        if (entries.size > limit && oldest !== undefined) entries.delete(oldest);
        return entry.assets;
      })().catch((error: unknown) => {
        // 一个文件加载失败时，停止本次任务中尚未完成的并行下载
        controller.abort();
        throw error;
      }).finally(() => {
        if (pending.get(key)?.controller === controller) pending.delete(key);
      });

      task = { controller, refresh, result, users: 0 };
      pending.set(key, task);
    }

    // 同一个下载可能被多个面板使用，最后一个面板退出时才取消
    const current = task;
    current.users++;
    const leave = () => {
      if (--current.users === 0 && signal?.aborted) current.controller.abort();
    };

    signal?.addEventListener('abort', leave, { once: true });
    try {
      const result = await current.result;
      signal?.throwIfAborted();
      return result;
    } finally {
      signal?.removeEventListener('abort', leave);
      if (!signal?.aborted) leave();
    }
  };
}
