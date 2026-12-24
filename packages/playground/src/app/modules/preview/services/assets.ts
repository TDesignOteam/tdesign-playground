import { RUNTIMES } from '@common/framework';

import { isRelease, parsePkg } from '../utils';
import { assetEntry, createAssetCache } from './assetCache';
import { fetchNpmFile } from './npm';
import { loadPkg } from './package';
import { loadRuntime } from './runtime';

import type { Environment } from '@common/project';
import type { PreviewAssets, PreviewLibrary } from '@common/protocol';

const assetsCache = createAssetCache<PreviewLibrary>(6);

export function loadPreviewAssets(
  environment: Environment,
  version: string,
  runtimeVersion: string | undefined,
  refreshId: number,
  storagePrefix: string,
  signal: AbortSignal,
): Promise<PreviewAssets> {
  const pkg = parsePkg(version, environment);
  if (!pkg && !isRelease(version)) return Promise.reject(new Error('请选择有效的稳定版本。'));

  const library = pkg ? loadPkg(pkg, refreshId, storagePrefix, signal) : loadRelease(environment, version, signal);
  const runtimes = loadRuntime(environment.framework, runtimeVersion ?? RUNTIMES[environment.framework].version, signal);
  return Promise.all([library, runtimes]).then(([assets, files]) => ({ ...assets, runtimes: files }));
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
      if (version.startsWith('0.')) throw new Error(`历史版本 ${key} 需要提供 ${entry.script} 和 ${entry.style}`, { cause: error });
      throw error;
    }
  }, signal);
}
