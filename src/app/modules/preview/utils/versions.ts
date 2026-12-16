import { libraryPackage } from '@common/framework';

import type { ReviewContext } from '@app/store/workspace';
import type { Framework } from '@common/framework';

export interface PkgSource {
  isPr: boolean;
  name: string;
  ref: string;
  url: string;
}

const RELEASE_PATTERN = /^\d+\.\d+\.\d+$/;

export const MIN_RELEASE_VERSION = '1.0.0';

const PKG_PATTERN = /^https:\/\/pkg\.pr\.new\/(?:Tencent\/(?:([a-z-]+)\/)?)?([a-z-]+)@(\d{1,6}|[a-f0-9]{7,40})$/i;

export function resolveVersion(version: string | undefined, latest: string | undefined) {
  return version ?? latest ?? '';
}

export function parsePkg(source: unknown, framework: Framework): PkgSource | undefined {
  if (typeof source !== 'string') return;

  const match = PKG_PATTERN.exec(source);
  if (!match) return;

  const [, repository, name, ref] = match;
  const packageName = libraryPackage(framework);
  if (name.toLowerCase() !== packageName) return;
  if (repository && repository.toLowerCase() !== packageName) return;
  // esm.sh 将七至四十位的十六进制引用视为提交标识，包括纯数字的短哈希
  return { isPr: ref.length < 7, name: packageName, ref: ref.toLowerCase(), url: source };
}

export function isRelease(version: unknown): version is string {
  return typeof version === 'string' && RELEASE_PATTERN.test(version)
    && compareReleases(version, MIN_RELEASE_VERSION) >= 0;
}

export function isPkg(source: unknown, framework: Framework): source is string {
  return Boolean(parsePkg(source, framework));
}

function reviewLabel(sha: string | undefined, review?: ReviewContext) {
  if (!review) return;
  if (sha === review.headSha) return `PR #${review.number}`;
  if (sha === review.baseSha) return review.base;
}

export function versionLink(version: string, framework: Framework, review?: ReviewContext) {
  if (isRelease(version)) {
    return {
      label: `正式版 ${version}`,
      href: `https://www.npmjs.com/package/${libraryPackage(framework)}/v/${version}`,
    };
  }

  const pkg = parsePkg(version, framework);
  if (!pkg) return;

  const repo = `https://github.com/Tencent/${pkg.name}`;
  if (pkg.isPr) return { label: `PR #${pkg.ref}`, href: `${repo}/pull/${pkg.ref}` };
  return {
    label: reviewLabel(pkg.ref, review) ?? `提交 ${pkg.ref.slice(0, 7)}`,
    href: `${repo}/commit/${pkg.ref}`,
  };
}

export function formatPkgLabel(source: string, framework: Framework, review?: ReviewContext) {
  const pkg = parsePkg(source, framework);
  if (!pkg) return source;

  const label = reviewLabel(pkg.ref, review);
  if (label) return `${label} · ${pkg.ref.slice(0, 7)}`;
  return pkg.isPr ? `PR ${pkg.ref}` : `Commit ${pkg.ref.slice(0, 7)}`;
}

export function compareReleases(a: string, b: string) {
  const [majorA, minorA, patchA] = a.split('.').map(Number);
  const [majorB, minorB, patchB] = b.split('.').map(Number);
  return (majorA - majorB) || (minorA - minorB) || (patchA - patchB);
}
