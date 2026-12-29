import { javascriptLanguage } from '@codemirror/lang-javascript';

import { assetEntry, createAssetCache } from '../assets';
import { resolvePreviewPackage } from '../esm';
import { getFileText } from '../resource';

import type { Environment } from '../../../../../common/config';
import type { parseExtension } from '../../../../../common/extensions';
import type { PreviewAssets } from '../../../../../common/protocol';

type Extension = NonNullable<ReturnType<typeof parseExtension>>;
type Scripts = Record<string, string>;

const MAX_BYTES = 24 * 1024 * 1024;
const MAX_SHIMS = 12;
const NODE_MODULE = /^\/node\/[a-z_]+\.mjs$/;

const CDN = 'https://esm.sh/';
const schedule = createQueue(2);
const cachedEntry = createAssetCache<Awaited<ReturnType<typeof bundle>>>(12);
const cachedExtension = createAssetCache<Awaited<ReturnType<typeof fetchExtension>>>(4);
const cachedLibraryImport = createAssetCache<string>(4);
const cachedShim = createAssetCache<string>(MAX_SHIMS);

/**
 * 从 esm.sh 入口与兼容模块中提取允许加载的静态依赖
 */
function imports(source: string, bundleImport?: (path: string) => string | undefined) {
  const paths = new Map<string, string | undefined>();
  const tree = javascriptLanguage.parser.parse(source);

  for (const item of tree.topNode.getChildren('ImportDeclaration')) {
    const literal = item.getChild('String');
    if (!literal) continue;
    const name = source.slice(literal.from + 1, literal.to - 1);
    const specifier = bundleImport?.(name);
    if (NODE_MODULE.test(name) || specifier) paths.set(name, specifier);
  }
  return paths;
}

export async function loadExtensionImports(entry: string, download: (path: string, specifier?: string) => Promise<string>, bundleImport?: (path: string) => string | undefined) {
  const modules: Record<string, string> = {};
  const requested = new Set<string>();
  const visiting = new Set<string>();

  // 先加载子模块，再按沙盒注册顺序登记使用方
  async function visit(source: string) {
    const requests = imports(source, bundleImport);
    const paths = [...requests.keys()].filter(path => !(path in modules));

    for (const path of paths) {
      if (visiting.has(path)) throw new Error('扩展兼容模块存在循环依赖。');
      requested.add(path);
    }

    if (requested.size > MAX_SHIMS) throw new Error('扩展兼容模块过多。');
    const scripts = await Promise.all(paths.map(path => download(path, requests.get(path))));

    for (const [index, path] of paths.entries()) {
      if (path in modules) continue;
      visiting.add(path);
      await visit(scripts[index]);
      visiting.delete(path);
      modules[path] = scripts[index];
    }
  }

  await visit(entry);
  return modules;
}

export function matchesBundle(path: string, resolved: string | null): resolved is string {
  if (!resolved?.endsWith('.bundle.mjs') || resolved.includes('..') || !/^\/[\w@./-]+$/.test(resolved)) {
    return false;
  }

  const root = path.slice(0, path.lastIndexOf('@') + 1);
  const [ref, ...subpath] = path.slice(root.length).split('/');
  const actual = resolved.slice(root.length + 1).split('/')[0];
  if (!resolved.startsWith('/' + root)) return false;

  // 版本范围和 latest 由 esm.sh 解析，固定版本和提交必须原样匹配
  if (ref === 'latest' || /^[~^]/.test(ref)) {
    if (!/^\d+\.\d+\.\d+$/.test(actual)) return false;
  } else if (actual !== ref) {
    return false;
  }
  return !subpath.length || resolved.endsWith('/' + subpath.join('/') + '.bundle.mjs');
}

export function matchesRepository(metadata: unknown, name: string, repo: string) {
  if (!metadata || typeof metadata !== 'object' || !('name' in metadata) || metadata.name !== name
    || !('repository' in metadata)) return false;

  const repository = metadata.repository;
  const url = repository && typeof repository === 'object' && 'url' in repository ? repository.url : repository;
  return typeof url === 'string' && url.replace(/^git\+/, '').replace(/\.git$/, '') === 'https://github.com/' + repo;
}

export function createQueue(limit: number) {
  const waiting: (() => void)[] = [];
  let running = 0;

  return async <T>(signal: AbortSignal, load: () => Promise<T>) => {
    if (running >= limit) {
      await new Promise<void>(resolve => waiting.push(resolve));
    } else {
      running++;
    }

    try {
      signal.throwIfAborted();
      return await load();
    } finally {
      const next = waiting.shift();

      if (next) {
        next();
      } else {
        running--;
      }
    }
  };
}

/**
 * 逐面板检查资源预算，通过后复用已下载的内容和转换任务
 */
export function prepareExtension(sources: Scripts, css: string, transform: (scripts: Scripts, signal: AbortSignal) => Promise<Scripts>) {
  const bytes = new Blob([...Object.values(sources), css]).size;
  const pending = createAssetCache<Scripts>(0);
  let compiled = false;

  return async (used: number, signal: AbortSignal) => {
    signal.throwIfAborted();
    const total = used + bytes;
    if (total > MAX_BYTES) throw new Error('当前面板扩展资源超过 24 MiB，请减少引用的依赖。');
    if (!compiled) {
      sources = await pending('modules', 0, async shared => assetEntry(await transform(sources, shared), false), signal);
      compiled = true;
    }
    return {
      css,
      modules: sources,
      total,
    };
  };
}

async function download(path: string, signal: AbortSignal, file: 'extension.bundle.mjs' | 'extension.css' | 'entry.mjs' = 'extension.bundle.mjs') {
  const response = await fetch(CDN + path, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
  });
  return getFileText(response, file, path);
}

async function bundle(path: string, external: string, signal: AbortSignal) {
  const response = await fetch(CDN + path + '?bundle&external=' + external + '&target=es2022', {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
  });
  const resolved = response.headers.get('x-esm-path');

  if (!response.ok || !matchesBundle(path, resolved)) {
    throw new Error('无法解析 ' + path + '（esm.sh HTTP ' + response.status + '）');
  }

  const pathRoot = resolved.slice(1, resolved.indexOf('/', resolved.lastIndexOf('@')));

  return {
    entry: await getFileText(response, 'entry.mjs', path),
    path: resolved.slice(1),
    root: pathRoot,
  };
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

  // 通用作用域的仓库由已发布的 npm 元数据确认，不能只信任输入的 PR 路径
  if (item.verifyRepository) {
    const repo = item.path.split('/').slice(1, 3).join('/');
    const response = await fetch('https://registry.npmjs.org/' + item.name + '/latest', {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    const metadata: unknown = JSON.parse(await getFileText(response, 'package.json', item.name + '@latest'));

    if (!matchesRepository(metadata, item.name, repo)) {
      throw new Error(item.name + ' 的 npm 仓库与预览链接不一致。');
    }
  }

  const { commit } = await resolvePreviewPackage(item.path, item.name, refresh, signal);
  return item.path.slice(0, item.path.lastIndexOf('@') + 1) + commit;
}

async function fetchExtension(item: Extension, entry: Awaited<ReturnType<typeof bundle>>, environment: Environment, runtime: string, libraryRoot: string, signal: AbortSignal) {
  const { root } = entry;
  const { libraryImport, name, style } = item;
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
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
  const cleanup = new AbortController();

  try {
    return await new Promise<Record<string, string>>((resolve, reject) => {
      timeout.addEventListener('abort', () => reject(timeout.reason), {
        once: true,
        signal: cleanup.signal,
      });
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

    // PR 或 latest 重新解析后仍指向同一产物时，复用固定版本的下载和转换结果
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
  return {
    loaded: {
      ...base,
      extensions,
      libraryCss,
    },
    resolved,
  };
}
