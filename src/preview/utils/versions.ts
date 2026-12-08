import { libraryPackage } from '../../common/framework';

import type { Framework } from '../../common/framework';

const RELEASE_PATTERN = /^\d+\.\d+\.\d+$/;
export const MIN_RELEASE_VERSION = '1.0.0';

const PR_PACKAGE_PATTERN = /^https:\/\/pkg\.pr\.new\/(?:Tencent\/(?:([a-z-]+)\/)?)?([a-z-]+)@([0-9]+|[a-f0-9]{7,40})$/i;

function prPackageRef(source: unknown, framework: Framework) {
  if (typeof source !== 'string') return;
  const match = PR_PACKAGE_PATTERN.exec(source);
  if (!match) return;

  const [, repository, name, ref] = match;
  const packageName = libraryPackage(framework);
  if (name.toLowerCase() !== packageName) return;
  if (repository && repository.toLowerCase() !== packageName) return;
  return ref;
}

export function isRelease(version: unknown): version is string {
  return typeof version === 'string' && RELEASE_PATTERN.test(version)
    && compareReleases(version, MIN_RELEASE_VERSION) >= 0;
}

export function isPrPackage(source: unknown, framework: Framework): source is string {
  return Boolean(prPackageRef(source, framework));
}

export function sourceLabel(source: string, framework: Framework) {
  const ref = prPackageRef(source, framework);
  if (!ref) return source;
  return /^[0-9]{1,9}$/.test(ref) ? `PR #${ref}` : `Commit ${ref.slice(0, 7)}`;
}

export function compareReleases(a: string, b: string) {
  const [majorA, minorA, patchA] = a.split('.').map(Number);
  const [majorB, minorB, patchB] = b.split('.').map(Number);
  return (majorA - majorB) || (minorA - minorB) || (patchA - patchB);
}
