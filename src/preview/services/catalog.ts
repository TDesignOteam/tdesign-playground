import { libraryPackage } from '../../common/framework';
import { compareReleases, isRelease, MIN_RELEASE_VERSION } from '../utils';

import type { Framework } from '../../common/framework';

export type VersionPair = [latest: string, previous: string];

export interface VersionCatalog {
  defaults: VersionPair;
  releases: string[];
}

interface NpmMetadata {
  'dist-tags'?: { latest?: string };
  versions?: Record<string, unknown>;
}

export async function loadCatalog(framework: Framework): Promise<VersionCatalog> {
  const response = await fetch(`https://registry.npmjs.org/${libraryPackage(framework)}`, {
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`npm 返回 HTTP ${response.status}`);

  const metadata: NpmMetadata = await response.json();
  const releases = Object.keys(metadata.versions ?? {}).filter(isRelease)
    .sort((a, b) => compareReleases(b, a));
  const tagged = metadata['dist-tags']?.latest;
  const latest = typeof tagged === 'string' && releases.includes(tagged) ? tagged : releases[0];
  const previous = releases.find(release => compareReleases(release, latest) < 0);
  if (!previous) throw new Error(`npm 未返回两个 ${MIN_RELEASE_VERSION} 及以上的稳定版本。`);

  return { releases, defaults: [latest, previous] };
}
