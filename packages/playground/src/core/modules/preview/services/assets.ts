import { RUNTIMES } from '@playground/common/framework';
import { localRuntimeFiles, reactRuntimeFiles, vueRuntimeFiles } from '@playground/common/runtime';

import { isLibraryRelease, isRuntimePair, isSupportedRuntime, parsePkg } from '../utils';
import { fetchPkgAssets } from './esm';
import { fetchNpmFile } from './npm';

import type { Environment } from '@playground/common/config';
import type { Framework } from '@playground/common/framework';
import type { PreviewAssets, PreviewLibrary } from '@playground/common/protocol';
import type { RuntimeFile } from '@playground/common/runtime';
import type { PkgSource } from '../utils';

interface AssetEntry<T> {
  assets: T;
  expiresAt: number;
}

type CachedPackage = AssetEntry<PreviewLibrary>;

const MAX_PACKAGES = 6;

const assetsCache = createAssetCache<PreviewLibrary>(6);
const cachedPackage = createAssetCache<PreviewLibrary>(MAX_PACKAGES);
const runtimeCache = createAssetCache<Record<string, string>>(6);

export function assetEntry<T>(assets: T, mutable: boolean): AssetEntry<T> {
  // PR 和 latest 可能随时更新，固定版本和提交保留七天
  const ttl = mutable ? 5 * 60_000 : 7 * 86_400_000;

  return {
    assets,
    expiresAt: Date.now() + ttl,
  };
}

export function createAssetCache<T>(limit: number) {
  const entries = new Map<string, AssetEntry<T> & { refresh: number }>();
  const pending = new Map<string, {
    controller: AbortController;
    refresh: number;
    result: Promise<T>;
    users: number;
  }>();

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
        entries.set(key, {
          ...entry,
          refresh,
        });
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

      task = {
        controller,
        refresh,
        result,
        users: 0,
      };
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
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PACKAGES)).map(key => cache.delete(key)));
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

function declaredRange(metadata: unknown, dependency: string) {
  if (!metadata || typeof metadata !== 'object' || !('dependencies' in metadata)) return;

  const dependencies = metadata.dependencies;
  if (!dependencies || typeof dependencies !== 'object' || !(dependency in dependencies)) return;

  const range = (dependencies as Record<string, unknown>)[dependency];
  return typeof range === 'string' ? range : undefined;
}

async function dependencyRange(packageName: string, version: string, dependency: string, signal: AbortSignal) {
  const text = await fetchNpmFile(packageName, version, 'package.json', signal);
  const range = declaredRange(JSON.parse(text), dependency);
  if (!range) throw new Error(`${packageName}@${version} 未声明 ${dependency} 依赖`);
  return range;
}

async function remoteRuntimeFiles(framework: Framework, version: string, signal: AbortSignal): Promise<RuntimeFile[]> {
  if (framework !== 'react') return vueRuntimeFiles(framework, version);

  const major = Number(version.split('.')[0]);
  const [scheduler, objectAssign] = await Promise.all([
    dependencyRange('react-dom', version, 'scheduler', signal),
    major <= 17 ? dependencyRange('react', version, 'object-assign', signal) : undefined,
  ]);

  return reactRuntimeFiles(version, {
    objectAssign,
    scheduler,
  });
}

/**
 * 为 Vue 3 全局构建补充模块工厂所需的导出
 */
function exportScript(framework: Framework, name: string, script: string) {
  return framework === 'vue-next' && name === 'vue' ? script + '\nmodule.exports = Vue;' : script;
}

/**
 * 按框架和运行时版本加载沙盒模块，默认版本使用同源文件
 */
export function loadRuntime(framework: Framework, version: string, signal: AbortSignal) {
  const local = version === RUNTIMES[framework].version;

  return runtimeCache(framework + '@' + version, 0, async (shared) => {
    const files = local ? localRuntimeFiles(framework) : await remoteRuntimeFiles(framework, version, shared);
    const entries = await Promise.all(files.map(async ({ file, name, packageName, version: fileVersion }) => {
      const script = await fetchNpmFile(packageName, fileVersion, file, shared, local);
      return [name, exportScript(framework, name, script)] as const;
    }));
    return assetEntry(Object.fromEntries(entries), false);
  }, signal);
}

export function loadPreviewAssets(
  environment: Environment,
  version: string,
  runtimeVersion: string | undefined,
  refreshId: number,
  storagePrefix: string,
  signal: AbortSignal,
): Promise<PreviewAssets> {
  const selectedRuntime = runtimeVersion ?? RUNTIMES[environment.framework].version;

  if (!isSupportedRuntime(selectedRuntime, environment)) {
    return Promise.reject(new Error('所选运行时版本不在当前环境支持范围内。'));
  }

  const pkg = parsePkg(version, environment);

  if (!pkg && !isLibraryRelease(version, environment)) {
    return Promise.reject(new Error('请选择有效的稳定版本。'));
  }

  const library = pkg ? loadPkg(pkg, refreshId, storagePrefix, signal) : loadRelease(environment, version, signal);
  const runtimes = loadRuntime(environment.framework, selectedRuntime, signal);

  return Promise.all([library, runtimes]).then(([assets, files]) => {
    if (!isRuntimePair(assets.version, selectedRuntime, environment)) {
      throw new Error('主库与 Vue 运行时版本不兼容，请选择对应的发布版本。');
    }
    return {
      ...assets,
      runtimes: files,
    };
  });
}

function loadRelease(environment: Environment, version: string, signal: AbortSignal) {
  const { entry, packageName } = environment;
  const key = `${packageName}@${version}`;
  const cacheKey = [key, entry.script, entry.style].join(':');
  const local = version === environment.version;

  return assetsCache(cacheKey, 0, async (shared) => {
    try {
      const [library, libraryCss] = await Promise.all([
        fetchNpmFile(packageName, version, entry.script, shared, local),
        fetchNpmFile(packageName, version, entry.style, shared, local),
      ]);

      return assetEntry({
        library,
        libraryCss,
        version,
      }, false);
    } catch (error) {
      shared.throwIfAborted();
      if (version.startsWith('0.')) {
        throw new Error(`历史版本 ${key} 需要提供 ${entry.script} 和 ${entry.style}`, { cause: error });
      }

      throw error;
    }
  }, signal);
}
