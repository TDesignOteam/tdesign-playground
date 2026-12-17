import { assetEntry, createAssetCache } from './assetCache';
import { getFileText, resolvePreviewPackage } from './esm';
import { createQueue, loadExtensionImports, matchesBundle, matchesRepository, MAX_SHIMS, prepareExtension } from './extensionImports';

import type { parseExtension } from '@common/extensions';
import type { Environment } from '@common/project';
import type { PreviewAssets } from '@common/protocol';

type Extension = NonNullable<ReturnType<typeof parseExtension>>;

const CDN = 'https://esm.sh/';
const schedule = createQueue(2);
const cachedEntry = createAssetCache<Awaited<ReturnType<typeof bundle>>>(12);
const cachedExtension = createAssetCache<Awaited<ReturnType<typeof fetchExtension>>>(4);
const cachedLibraryImport = createAssetCache<string>(4);
const cachedShim = createAssetCache<string>(MAX_SHIMS);

async function download(path: string, signal: AbortSignal, file: 'extension.bundle.mjs' | 'extension.css' | 'entry.mjs' = 'extension.bundle.mjs') {
  const response = await fetch(CDN + path, { credentials: 'omit', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) });
  const mime = response.headers.get('content-type') ?? '';
  const supported = file.endsWith('.css') ? /^text\/css\b/i : /^(?:application|text)\/javascript\b/i;
  if (response.ok && !supported.test(mime)) throw new Error('扩展依赖文件类型不匹配：' + mime);
  return getFileText(response, file);
}

async function bundle(path: string, external: string, signal: AbortSignal) {
  const response = await fetch(CDN + path + '?bundle&external=' + external + '&target=es2022', {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
  });
  const resolved = response.headers.get('x-esm-path');

  if (!response.ok || !matchesBundle(path, resolved)) {
    throw new Error('无法解析 ' + path + '（esm.sh HTTP ' + response.status + '）');
  }

  const pathRoot = resolved.slice(1, resolved.indexOf('/', resolved.lastIndexOf('@')));
  return { root: pathRoot, path: resolved.slice(1), entry: await getFileText(response, 'entry.mjs') };
}

function loadLibraryImport(path: string, runtime: string, signal: AbortSignal) {
  return cachedLibraryImport(runtime + ':' + path, 0, async (shared) => {
    const imported = await bundle(path, runtime, shared);
    return assetEntry(await download(imported.path, shared), false);
  }, signal);
}

function loadShim(name: string, signal: AbortSignal, specifier?: string) {
  return cachedShim(specifier ?? name, 0, async (shared) => {
    if (specifier) {
      const shim = await bundle(specifier, '', shared);
      return assetEntry(await download(shim.path, shared), false);
    }
    return assetEntry(await download(name.slice(1), shared, 'entry.mjs'), false);
  }, signal);
}

async function packagePath(item: Extension, refresh: boolean, signal: AbortSignal) {
  if (!item.path.startsWith('pr/')) return item.path;

  // 通用作用域的仓库由已发布的 npm 元数据确认，不能只信任输入的 PR 路径。
  if (item.verifyRepository) {
    const repo = item.path.split('/').slice(1, 3).join('/');
    const response = await fetch('https://registry.npmjs.org/' + item.name + '/latest', {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    const metadata: unknown = JSON.parse(await getFileText(response, 'package.json'));
    if (!matchesRepository(metadata, item.name, repo)) throw new Error(item.name + ' 的 npm 仓库与预览链接不一致。');
  }

  const { commit } = await resolvePreviewPackage(item.path, item.name, refresh, signal);
  return item.path.slice(0, item.path.lastIndexOf('@') + 1) + commit;
}

async function fetchExtension(item: Extension, entry: Awaited<ReturnType<typeof bundle>>, environment: Environment, runtime: string, libraryRoot: string, signal: AbortSignal) {
  const { root } = entry;
  const { name, style, libraryImport } = item;
  const [script, css, sources, peer] = await Promise.all([
    download(entry.path, signal),
    style ? download(root + '/' + style + '?raw', signal, 'extension.css') : '',
    loadExtensionImports(entry.entry, (path, specifier) => loadShim(path, signal, specifier), environment.bundleImport),
    libraryImport ? loadLibraryImport(libraryRoot + '/' + libraryImport, runtime, signal) : undefined,
  ]);
  if (peer) sources[environment.packageName + '/' + libraryImport] = peer;
  sources[name] = script;
  return prepareExtension(sources, css, (scripts, shared) => schedule(shared, () => transform(scripts, shared)));
}

async function transform(sources: Record<string, string>, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./extensions.worker.ts', import.meta.url), { type: 'module' });
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
  const cleanup = new AbortController();

  try {
    return await new Promise<Record<string, string>>((resolve, reject) => {
      timeout.addEventListener('abort', () => reject(timeout.reason), { once: true, signal: cleanup.signal });
      worker.onmessage = (event: MessageEvent<Record<string, string>>) => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(sources);
    });
  } finally {
    cleanup.abort();
    worker.terminate();
  }
}

export async function loadExtensions(selected: Extension[], environment: Environment, base: PreviewAssets, refreshId: number, signal: AbortSignal) {
  const extensions: Record<string, string> = {};
  const resolved = new Map<string, string>();
  const { framework, packageName: library, repository } = environment;
  const root = base.pkgCommit ? 'pr/' + repository + '/' + library + '@' + base.pkgCommit : library + '@' + base.version;
  let libraryCss = base.libraryCss;
  let bytes = 0;

  const runtime = framework === 'react' ? 'react,react-dom' : 'vue';
  const external = runtime + ',' + library;

  for (const item of selected) {
    const refresh = item.mutable ? refreshId : 0;
    const entry = await cachedEntry([external, item.path, item.verifyRepository].join(':'), refresh, shared => schedule(shared, async () => {
      const path = await packagePath(item, Boolean(refresh), shared);
      return assetEntry(await bundle(path, external, shared), item.mutable);
    }), signal);

    if (item.mutable) {
      const source = (path: string) => path.replace(/^pr\//, 'https://pkg.pr.new/');
      resolved.set(source(item.path), source(entry.root));
    }

    // PR 或 latest 重新解析后仍指向同一产物时，复用固定版本的下载和转换结果。
    const peer = item.libraryImport ? root + '/' + item.libraryImport : '';
    const key = [external, entry.path, peer, item.style].join(':');
    const prepare = await cachedExtension(key, 0, shared => schedule(shared, async () => {
      const assets = await fetchExtension(item, entry, environment, runtime, root, shared);
      return assetEntry(assets, false);
    }), signal);

    const loaded = await prepare(bytes, signal);
    bytes = loaded.total;
    Object.assign(extensions, loaded.modules);
    if (loaded.css) libraryCss += '\n' + loaded.css;
  }
  return { loaded: { ...base, extensions, libraryCss }, resolved };
}
