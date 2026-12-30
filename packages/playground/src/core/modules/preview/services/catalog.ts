import { RUNTIMES } from '@playground/common/framework';

import { compareReleases, isLibraryRelease, isSupportedRuntime } from '../utils';
import { getFileText } from './resource';

import type { Environment } from '@playground/common/config';

export interface VersionCatalog {
  latest: string;
  releases: string[];
}

interface NpmMetadata {
  'dist-tags'?: { latest?: string };
  versions?: Record<string, unknown>;
}

async function releaseCatalog(packageName: string, accept: (version: string) => boolean): Promise<VersionCatalog> {
  const response = await fetch(`https://registry.npmjs.org/${packageName}`, {
    credentials: 'omit',
    // 使用精简元数据，只读取版本列表和 latest 标签
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`npm 返回 HTTP ${response.status}`);

  const metadata: NpmMetadata = JSON.parse(await getFileText(response, 'catalog.json', packageName));
  const releases = Object.keys(metadata.versions ?? {}).filter(accept)
    .sort((a, b) => compareReleases(b, a));
  const tagged = metadata['dist-tags']?.latest;
  const latest = typeof tagged === 'string' && releases.includes(tagged) ? tagged : releases[0];
  if (!latest) throw new Error(`npm 未返回 ${packageName} 的可用稳定版本。`);
  return {
    latest,
    releases,
  };
}

export function loadCatalog(environment: Environment) {
  const { minRelease = '0.0.0', packageName } = environment;
  return releaseCatalog(packageName, version => isLibraryRelease(version, environment) && compareReleases(version, minRelease) >= 0);
}

/**
 * 读取环境支持范围内的稳定运行时版本
 */
export function loadRuntimeCatalog(environment: Environment) {
  return releaseCatalog(RUNTIMES[environment.framework].package, version => isSupportedRuntime(version, environment));
}
