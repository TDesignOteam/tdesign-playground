import { libraryPackage } from '@common/framework';

import { assetEntry, createAssetCache } from './assetCache';
import { getFileText, resolvePreviewPackage } from './esm';
import { createQueue, loadExtensionImports, matchesBundle, matchesRepository, MAX_SHIMS, prepareExtension } from './extensionImports';

import type { parseExtension } from '@common/extensions';
import type { Framework } from '@common/framework';
import type { PreviewAssets } from '@common/protocol';

type Extension = NonNullable<ReturnType<typeof parseExtension>>;

const CDN = 'https://esm.sh/';
const schedule = createQueue(2);
const HOOKS = 'es/config-provider/hooks';
const cachedEntry = createAssetCache<Awaited<ReturnType<typeof bundle>>>(12);
const cachedExtension = createAssetCache<Awaited<ReturnType<typeof fetchExtension>>>(4);
const cachedHooks = createAssetCache<string>(4);
const cachedShim = createAssetCache<string>(MAX_SHIMS);

async function download(path: string, signal: AbortSignal, file: 'extension.bundle.mjs' | 'es/style/index.css' | 'entry.mjs' = 'extension.bundle.mjs') {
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
  return { path: resolved.slice(1), entry: await getFileText(response, 'entry.mjs') };
}

function loadHooks(root: string, signal: AbortSignal) {
  return cachedHooks(root, 0, async (shared) => {
    const hooks = await bundle(root + '/' + HOOKS, 'vue', shared);
    return assetEntry(await download(hooks.path, shared), false);
  }, signal);
}

function loadShim(name: string, signal: AbortSignal) {
  return cachedShim(name, 0, async (shared) => {
    if (name.startsWith('/omi@')) {
      const omi = await bundle(name.slice(1).split('?')[0].replace('^', ''), '', shared);
      return assetEntry(await download(omi.path, shared), false);
    }
    return assetEntry(await download(name.slice(1), shared, 'entry.mjs'), false);
  }, signal);
}

async function packagePath(item: Extension, refresh: boolean, signal: AbortSignal) {
  if (!item.path.startsWith('pr/')) return item.path;

  // 通用作用域的仓库由已发布的 npm 元数据确认，不能只信任输入的 PR 路径。
  if (item.name.startsWith('@tdesign/') && !/^@tdesign\/web-components(?:-chat)?$/.test(item.name)) {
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

async function fetchExtension(name: string, entry: Awaited<ReturnType<typeof bundle>>, hooksRoot: string, signal: AbortSignal) {
  const root = entry.path.slice(0, entry.path.indexOf('/', entry.path.lastIndexOf('@')));
  const [script, css, sources, config] = await Promise.all([
    download(entry.path, signal),
    hooksRoot ? download(root + '/es/style/index.css?raw', signal, 'es/style/index.css') : '',
    loadExtensionImports(entry.entry, name => loadShim(name, signal)),
    hooksRoot ? loadHooks(hooksRoot, signal) : undefined,
  ]);
  if (config) sources['tdesign-vue-next/' + HOOKS] = config;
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

export async function loadExtensions(selected: Extension[], framework: Framework, base: PreviewAssets, refreshId: number, signal: AbortSignal) {
  const extensions: Record<string, string> = {};
  const root = base.pkgCommit ? 'pr/Tencent/tdesign-vue-next/tdesign-vue-next@' + base.pkgCommit : 'tdesign-vue-next@' + base.version;
  let libraryCss = base.libraryCss;
  let bytes = 0;

  const runtime = framework === 'react' ? 'react,react-dom' : 'vue';
  const external = runtime + ',' + libraryPackage(framework);

  for (const item of selected) {
    const refresh = item.mutable ? refreshId : 0;
    const entry = await cachedEntry(framework + ':' + item.path, refresh, shared => schedule(shared, async () => {
      const path = await packagePath(item, Boolean(refresh), shared);
      return assetEntry(await bundle(path, external, shared), item.mutable);
    }), signal);

    // PR 或 latest 重新解析后仍指向同一产物时，复用固定版本的下载和转换结果。
    const hooksRoot = item.name === '@tdesign-vue-next/chat' ? root : '';
    const key = [framework, entry.path, hooksRoot].join(':');
    const prepare = await cachedExtension(key, 0, shared => schedule(shared, async () => {
      const assets = await fetchExtension(item.name, entry, hooksRoot, shared);
      return assetEntry(assets, false);
    }), signal);

    const loaded = await prepare(bytes, signal);
    bytes = loaded.total;
    Object.assign(extensions, loaded.modules);
    if (loaded.css) libraryCss += '\n' + loaded.css;
  }
  return { ...base, extensions, libraryCss };
}
