import { BUILTIN, COMPOSITION_API_VERSION } from '@common/builtin';
import { libraryPackage, RUNTIMES } from '@common/framework';

import { isRelease, parsePkg } from '../utils';
import { fetchNpmFile } from './npm';
import { loadPkg } from './package';

import type { Framework } from '@common/framework';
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

export function loadPreviewAssets(framework: Framework, version: string, refreshId = 0): Promise<PreviewAssets> {
  const pkg = parsePkg(version, framework);

  if (pkg) {
    return Promise.all([loadPkg(pkg, refreshId), loadRuntime(framework)])
      .then(([assets, runtime]) => ({ ...assets, ...runtime }));
  }

  if (!isRelease(version)) return Promise.reject(new Error(`请选择有效的稳定版本。`));

  const packageName = libraryPackage(framework);
  const key = `${packageName}@${version}`;
  const cached = assetsCache.get(key);
  if (cached) return cached;

  const assets = Promise.all([
    fetchNpmFile(packageName, version, 'dist/tdesign.min.js', version === BUILTIN[framework]),
    fetchNpmFile(packageName, version, 'dist/tdesign.min.css', version === BUILTIN[framework]),
    loadRuntime(framework),
  ]).then(([library, libraryCss, runtime]) => ({ version, library, libraryCss, ...runtime })).catch((error: unknown) => {
    if (assetsCache.get(key) === assets) assetsCache.delete(key);
    if (version.startsWith('0.')) throw new Error('历史版本 ' + key + ' 需要提供 dist/tdesign.min.js 和 dist/tdesign.min.css，请检查产物或网络。', { cause: error });
    throw error;
  });

  // 仅缓存最近使用的版本，限制重复运行时保留的组件库数量
  if (assetsCache.size >= 6) {
    const oldest = assetsCache.keys().next().value;
    if (oldest !== undefined) assetsCache.delete(oldest);
  }

  assetsCache.set(key, assets);
  return assets;
}
