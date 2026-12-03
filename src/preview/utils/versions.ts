const RELEASE_PATTERN = /^\d+\.\d+\.\d+$/;
export const MIN_RELEASE_VERSION = '1.0.0';

const PR_PACKAGE_PATTERN = /^https:\/\/pkg\.pr\.new\/(?:Tencent\/(?:tdesign-react\/)?)?tdesign-react@([0-9]+|[a-f0-9]{7,40})$/i;

export function isRelease(version: unknown): version is string {
  return typeof version === 'string' && RELEASE_PATTERN.test(version)
    && compareReleases(version, MIN_RELEASE_VERSION) >= 0;
}

export function isPrPackage(source: unknown): source is string {
  return typeof source === 'string' && PR_PACKAGE_PATTERN.test(source);
}

export function sourceLabel(source: string) {
  const ref = PR_PACKAGE_PATTERN.exec(source)?.[1];
  if (!ref) return source;
  return /^[0-9]{1,9}$/.test(ref) ? `PR #${ref}` : `Commit ${ref.slice(0, 7)}`;
}

export function compareReleases(a: string, b: string) {
  const [majorA, minorA, patchA] = a.split('.').map(Number);
  const [majorB, minorB, patchB] = b.split('.').map(Number);
  return (majorA - majorB) || (minorA - minorB) || (patchA - patchB);
}
