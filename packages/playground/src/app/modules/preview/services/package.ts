import { assetEntry, createAssetCache } from './assetCache.ts';
import { fetchPkgAssets } from './esm.ts';

import type { PreviewLibrary } from '@common/protocol';
import type { PkgSource } from '../utils';
import type { AssetEntry } from './assetCache.ts';

const MAX_ENTRIES = 6;
const cachedPackage = createAssetCache<PreviewLibrary>(MAX_ENTRIES);

type CachedPackage = AssetEntry<PreviewLibrary>;

function isFresh(entry: unknown): entry is CachedPackage {
  if (!entry || typeof entry !== 'object' || !('expiresAt' in entry) || !('assets' in entry)
    || typeof entry.expiresAt !== 'number' || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= Date.now()) return false;

  const assets = entry.assets;

  return Boolean(assets && typeof assets === 'object'
    && 'pkgCommit' in assets && typeof assets.pkgCommit === 'string' && /^[a-f0-9]{7,40}$/.test(assets.pkgCommit)
    && 'version' in assets && typeof assets.version === 'string'
    && 'library' in assets && typeof assets.library === 'string' && assets.library
    && 'libraryCss' in assets && typeof assets.libraryCss === 'string' && assets.libraryCss);
}

async function openCache(cacheName: string) {
  try {
    return await globalThis.caches?.open(cacheName);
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

async function loadEntry(pkg: PkgSource, refresh: boolean, cacheName: string, signal: AbortSignal) {
  const cache = await openCache(cacheName);

  if (!refresh) {
    const cached = await loadCachedPackage(cache, pkg.url);
    if (cached) return cached;
  }

  signal.throwIfAborted();
  const assets = await fetchPkgAssets(pkg, refresh, signal);
  signal.throwIfAborted();
  const entry = assetEntry(assets, pkg.isPr);
  await saveCache(cache, pkg.url, entry);
  return entry;
}

export function loadPkg(pkg: PkgSource, refreshId: number, storagePrefix: string, signal: AbortSignal) {
  const cacheName = storagePrefix + '-pkgs';
  const key = cacheName + ':' + pkg.url;
  const refresh = pkg.isPr ? refreshId : 0;

  return cachedPackage(key, refresh, (shared) => {
    const load = () => loadEntry(pkg, Boolean(refresh), cacheName, shared);
    // 同一地址的下载在多个标签页之间互斥，避免并发写入缓存
    return navigator.locks ? navigator.locks.request(key, { signal: shared }, load) : load();
  }, signal);
}
