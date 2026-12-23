import satisfies from 'semver/functions/satisfies.js';
import { javascriptLanguage } from '@codemirror/lang-javascript';

import { assetEntry, createAssetCache } from './assetCache.ts';

type Scripts = Record<string, string>;

const MAX_BYTES = 24 * 1024 * 1024;

export const MAX_SHIMS = 12;

const NODE_MODULE = /^\/node\/[a-z_]+\.mjs$/;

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

  /**
   * 按沙盒注册顺序先加载子模块，再登记使用方
   */
  async function visit(source: string): Promise<void> {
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

  if (ref.startsWith('^') || ref.startsWith('~')) {
    if (!satisfies(actual, ref)) return false;
  } else if (ref === 'latest' ? !/^\d+\.\d+\.\d+$/.test(actual) : actual !== ref) {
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
    return { css, modules: sources, total };
  };
}
