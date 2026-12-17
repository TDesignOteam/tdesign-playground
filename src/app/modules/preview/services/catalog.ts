import { libraryPackage } from '@common/framework';

import { compareReleases, isRelease, MIN_RELEASE_VERSION } from '../utils';

import type { Framework } from '@common/framework';

export interface VersionCatalog {
  latest: string;
  releases: string[];
}

interface NpmMetadata {
  'dist-tags'?: { latest?: string };
  versions?: Record<string, unknown>;
}

export async function loadCatalog(framework: Framework): Promise<VersionCatalog> {
  const response = await fetch(`https://registry.npmjs.org/${libraryPackage(framework)}`, {
    // 使用精简元数据，只读取版本列表和 latest 标签
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`npm 返回 HTTP ${response.status}`);

  const metadata: NpmMetadata = await response.json();
  const releases = Object.keys(metadata.versions ?? {}).filter(version => isRelease(version) && compareReleases(version, MIN_RELEASE_VERSION) >= 0)
    .sort((a, b) => compareReleases(b, a));
  const tagged = metadata['dist-tags']?.latest;
  const latest = typeof tagged === 'string' && releases.includes(tagged) ? tagged : releases[0];
  if (!latest) throw new Error(`npm 未返回 ${MIN_RELEASE_VERSION} 及以上的稳定版本。`);
  return { latest, releases };
}
