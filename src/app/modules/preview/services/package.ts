import type { Framework } from '../../../../common/framework';
import type { PreviewAssets } from '../../../../common/protocol';
import type { PkgRequest, PkgResult } from '../workers/pkg.worker';

const CACHE_NAME = 'tdesign-playground-pkgs';
const MAX_ENTRIES = 6;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface CachedPackage {
  assets: PreviewAssets;
  expiresAt: number;
}

const memory = new Map<string, CachedPackage>();
const pending = new Map<string, { refresh: boolean; result: Promise<CachedPackage> }>();

function downloadPkg(request: PkgRequest) {
  return new Promise<PreviewAssets>((resolve, reject) => {
    const worker = new Worker(new URL('../workers/pkg.worker.ts', import.meta.url), { type: 'module' });

    function finish() {
      worker.terminate();
    }

    worker.onmessage = ({ data }: MessageEvent<PkgResult>) => {
      finish();
      if ('error' in data) {
        reject(new Error(data.error));
      } else {
        resolve(data.assets);
      }
    };

    worker.onerror = () => {
      finish();
      reject(new Error('无法启动测试包解析器。'));
    };

    worker.postMessage(request);
  });
}

function isFresh(entry: unknown): entry is CachedPackage {
  if (!entry || typeof entry !== 'object' || !('expiresAt' in entry) || !('assets' in entry)
    || typeof entry.expiresAt !== 'number' || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= Date.now()) return false;

  const assets = entry.assets;

  return Boolean(assets && typeof assets === 'object'
    && 'version' in assets && typeof assets.version === 'string'
    && 'library' in assets && typeof assets.library === 'string' && assets.library
    && 'css' in assets && typeof assets.css === 'string' && assets.css);
}

async function openCache() {
  try {
    return await globalThis.caches?.open(CACHE_NAME);
  } catch {
    return undefined;
  }
}

async function loadCachedPackage(cache: Cache | undefined, url: string) {
  try {
    const response = await cache?.match(url);
    const entry: unknown = await response?.json();
    if (isFresh(entry)) return entry;
  } catch {
    // 缓存不可用或内容无效时，后续流程重新下载测试包
  }
}

async function saveCache(cache: Cache | undefined, url: string, entry: CachedPackage) {
  if (!cache) return;

  try {
    await cache.put(url, new Response(JSON.stringify(entry), {
      headers: { 'Content-Type': 'application/json' },
    }));
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map(key => cache.delete(key)));
  } catch {
    // 存储被禁用或空间不足时，当前页面仍可使用已下载的测试包
  }
}

async function loadPackage(framework: Framework, url: string, refresh: boolean) {
  const cache = await openCache();

  if (!refresh) {
    const cached = await loadCachedPackage(cache, url);
    if (cached) return cached;
  }

  const assets = await downloadPkg({ framework, url });
  const ref = url.slice(url.lastIndexOf('@') + 1);
  // 数字引用仍可能更新，因此短时缓存，提交标识在有效期内保持不变
  const expiresAt = Date.now() + (/^\d+$/.test(ref) ? 5 * MINUTE : 7 * DAY);
  const entry = { assets, expiresAt };
  await saveCache(cache, url, entry);
  return entry;
}

export async function loadPkg(framework: Framework, url: string, refresh: boolean): Promise<PreviewAssets> {
  const active = pending.get(url);
  if (active && (!refresh || active.refresh)) return (await active.result).assets;

  const cached = memory.get(url);
  if (!refresh && isFresh(cached)) return cached.assets;

  const result = (async () => {
    // 手动刷新在已有加载完成后更新缓存，避免旧请求覆盖新结果
    await active?.result.catch(() => {});
    const load = () => loadPackage(framework, url, refresh);
    // 同一地址的下载在多个标签页之间互斥，避免并发写入缓存
    const entry = await (navigator.locks ? navigator.locks.request(`${CACHE_NAME}:${url}`, load) : load());
    memory.delete(url);
    memory.set(url, entry);
    if (memory.size > MAX_ENTRIES) {
      const oldest = memory.keys().next().value;
      if (oldest !== undefined) memory.delete(oldest);
    }
    return entry;
  })();

  pending.set(url, { refresh, result });
  try {
    return (await result).assets;
  } finally {
    if (pending.get(url)?.result === result) pending.delete(url);
  }
}
