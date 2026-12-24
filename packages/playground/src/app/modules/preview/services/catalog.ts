import { RUNTIMES } from '@common/framework';

import { compareReleases, isRelease } from '../utils';
import { getFileText } from './resource';

import type { Framework } from '@common/framework';
import type { Environment } from '@common/project';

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
  const releases = Object.keys(metadata.versions ?? {}).filter(version => isRelease(version) && accept(version))
    .sort((a, b) => compareReleases(b, a));
  const tagged = metadata['dist-tags']?.latest;
  const latest = typeof tagged === 'string' && releases.includes(tagged) ? tagged : releases[0];
  if (!latest) throw new Error(`npm 未返回 ${packageName} 的可用稳定版本。`);
  return { latest, releases };
}

export function loadCatalog(environment: Environment) {
  const { minRelease = '0.0.0', packageName } = environment;
  return releaseCatalog(packageName, version => compareReleases(version, minRelease) >= 0);
}

// Vue 2 与 Vue 3 共享包名，只列出默认版本所在主版本；React 可跨主版本切换
function runtimeReleaseFilter(framework: Framework, minRelease: string) {
  const major = framework === 'react' ? '' : RUNTIMES[framework].version.split('.')[0] + '.';
  return (version: string) => version.startsWith(major) && compareReleases(version, minRelease) >= 0;
}

/**
 * 读取运行时不低于下限的稳定版本
 */
export function loadRuntimeCatalog(framework: Framework, minRelease = '0.0.0') {
  return releaseCatalog(RUNTIMES[framework].package, runtimeReleaseFilter(framework, minRelease));
}
