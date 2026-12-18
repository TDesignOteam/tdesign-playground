import { COMPOSITION_API_VERSION, RUNTIMES } from '@common/framework';

import { isRelease, parsePkg } from '../utils';
import { fetchNpmFile } from './npm';
import { loadPkg } from './package';

import type { Framework } from '@common/framework';
import type { Environment } from '@common/project';
import type { PreviewAssets } from '@common/protocol';

type VueFramework = Exclude<Framework, 'react'>;
type RuntimeAssets = Pick<PreviewAssets, 'runtime' | 'compositionApi'>;

const assetsCache = new Map<string, Promise<PreviewAssets>>();
const runtimeCache = new Map<VueFramework, Promise<RuntimeAssets>>();

async function fetchVueRuntime(framework: VueFramework): Promise<RuntimeAssets> {
  const runtimeConfig = RUNTIMES[framework];

  if (framework === 'vue-next') {
    const runtime = await fetchNpmFile(runtimeConfig.package, runtimeConfig.version, runtimeConfig.file, true);
    return { runtime };
  }

  const [runtime, compositionApi] = await Promise.all([
    fetchNpmFile(runtimeConfig.package, runtimeConfig.version, runtimeConfig.file, true),
    fetchNpmFile('@vue/composition-api', COMPOSITION_API_VERSION, 'dist/vue-composition-api.prod.js', true),
  ]);
  return { runtime, compositionApi };
}

function loadRuntime(framework: Framework) {
  if (framework === 'react') return Promise.resolve({});

  const cached = runtimeCache.get(framework);
  if (cached) return cached;

  const runtime = fetchVueRuntime(framework).catch((error: unknown) => {
    runtimeCache.delete(framework);
    throw error;
  });

  runtimeCache.set(framework, runtime);
  return runtime;
}

export function loadPreviewAssets(environment: Environment, version: string, refreshId: number, storagePrefix: string): Promise<PreviewAssets> {
  const pkg = parsePkg(version, environment);
  if (!pkg && !isRelease(version)) return Promise.reject(new Error('请选择有效的稳定版本。'));

  const library = pkg ? loadPkg(pkg, refreshId, storagePrefix) : loadRelease(environment, version);
  return Promise.all([library, loadRuntime(environment.framework)]).then(([assets, runtime]) => ({ ...assets, ...runtime }));
}

function loadRelease(environment: Environment, version: string) {
  const { packageName, entry } = environment;
  const key = `${packageName}@${version}`;
  const cacheKey = [key, entry.script, entry.style].join(':');
  const cached = assetsCache.get(cacheKey);
  if (cached) return cached;

  const assets = Promise.all([
    fetchNpmFile(packageName, version, entry.script, version === environment.version),
    fetchNpmFile(packageName, version, entry.style, version === environment.version),
  ]).then(([library, libraryCss]) => ({ version, library, libraryCss })).catch((error: unknown) => {
    if (assetsCache.get(cacheKey) === assets) assetsCache.delete(cacheKey);
    if (version.startsWith('0.')) throw new Error(`历史版本 ${key} 需要提供 ${entry.script} 和 ${entry.style}，请检查产物或网络。`, { cause: error });
    throw error;
  });

  // 仅缓存最近使用的版本，限制重复运行时保留的组件库数量
  if (assetsCache.size >= 6) {
    const oldest = assetsCache.keys().next().value;
    if (oldest !== undefined) assetsCache.delete(oldest);
  }

  assetsCache.set(cacheKey, assets);
  return assets;
}
