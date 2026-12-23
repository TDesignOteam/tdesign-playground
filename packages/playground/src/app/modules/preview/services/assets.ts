import { COMPOSITION_API_VERSION, RUNTIMES } from '@common/framework';

import { isRelease, parsePkg } from '../utils';
import { assetEntry, createAssetCache } from './assetCache';
import { fetchNpmFile } from './npm';
import { loadPkg } from './package';

import type { Framework } from '@common/framework';
import type { Environment } from '@common/project';
import type { PreviewAssets } from '@common/protocol';

type RuntimeAssets = Pick<PreviewAssets, 'runtime' | 'compositionApi'>;

const assetsCache = createAssetCache<PreviewAssets>(6);
const runtimeCache = createAssetCache<RuntimeAssets>(2);

function loadRuntime(framework: Framework, signal: AbortSignal) {
  if (framework === 'react') return Promise.resolve({});
  return runtimeCache(framework, 0, async (shared) => {
    const config = RUNTIMES[framework];
    const [runtime, compositionApi] = await Promise.all([
      fetchNpmFile(config.package, config.version, config.file, shared, true),
      framework === 'vue' ? fetchNpmFile('@vue/composition-api', COMPOSITION_API_VERSION, 'dist/vue-composition-api.prod.js', shared, true) : undefined,
    ]);
    if (compositionApi) return assetEntry({ compositionApi, runtime }, false);
    return assetEntry({ runtime }, false);
  }, signal);
}

export function loadPreviewAssets(environment: Environment, version: string, refreshId: number, storagePrefix: string, signal: AbortSignal): Promise<PreviewAssets> {
  const pkg = parsePkg(version, environment);
  if (!pkg && !isRelease(version)) return Promise.reject(new Error('请选择有效的稳定版本。'));

  const library = pkg ? loadPkg(pkg, refreshId, storagePrefix, signal) : loadRelease(environment, version, signal);
  return Promise.all([library, loadRuntime(environment.framework, signal)]).then(([assets, runtime]) => ({ ...assets, ...runtime }));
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
      return assetEntry({ library, libraryCss, version }, false);
    } catch (error) {
      shared.throwIfAborted();
      if (version.startsWith('0.')) {
        throw new Error(`历史版本 ${key} 需要提供 ${entry.script} 和 ${entry.style}`, { cause: error });
      }

      throw error;
    }
  }, signal);
}
