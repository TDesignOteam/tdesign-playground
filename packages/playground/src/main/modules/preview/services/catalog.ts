import { compareReleases, isRelease } from '../utils';
import { getFileText } from './resource';

import type { Environment } from '../../../../common/type';

export interface VersionCatalog {
  latest: string;
  releases: string[];
}

interface NpmMetadata {
  'dist-tags'?: { latest?: string };
  versions?: Record<string, unknown>;
}

export async function loadCatalog(environment: Environment): Promise<VersionCatalog> {
  const { minRelease = '0.0.0' } = environment;
  const response = await fetch(`https://registry.npmjs.org/${environment.packageName}`, {
    credentials: 'omit',
    // 使用精简元数据，只读取版本列表和 latest 标签
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`npm 返回 HTTP ${response.status}`);

  const metadata: NpmMetadata = JSON.parse(await getFileText(response, 'catalog.json'));
  const releases = Object.keys(metadata.versions ?? {}).filter(version => isRelease(version) && compareReleases(version, minRelease) >= 0)
    .sort((a, b) => compareReleases(b, a));
  const tagged = metadata['dist-tags']?.latest;
  const latest = typeof tagged === 'string' && releases.includes(tagged) ? tagged : releases[0];
  if (!latest) throw new Error(`npm 未返回 ${minRelease} 及以上的稳定版本。`);
  return { latest, releases };
}
