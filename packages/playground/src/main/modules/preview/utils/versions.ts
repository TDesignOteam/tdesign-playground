import type { Environment } from '../../../../common/config';
import type { ReviewContext } from '../../workspace';

export interface PkgSource {
  entry: Environment['entry'];
  isPr: boolean;
  name: string;
  ref: string;
  repo: string;
  url: string;
}

const RELEASE_PATTERN = /^\d+\.\d+\.\d+$/;

const PKG_PATTERN = /^https:\/\/pkg\.pr\.new\/(?:([\w-]+)\/(?:([\w-]+)\/)?)?([a-z-]+)@(\d{1,6}|[a-f0-9]{7,40})$/i;

export function parsePkg(source: unknown, environment: Environment): PkgSource | undefined {
  if (typeof source !== 'string') return;

  const match = PKG_PATTERN.exec(source);
  if (!match) return;

  const [, owner, project, name, ref] = match;
  const repo = environment.repository;
  const [expectedOwner, expectedProject] = repo.toLowerCase().split('/');
  const packageName = environment.packageName;
  if (name.toLowerCase() !== packageName) return;
  if (owner && owner.toLowerCase() !== expectedOwner) return;
  if (project && project.toLowerCase() !== expectedProject) return;
  // esm.sh 将七至四十位的十六进制引用视为提交标识，包括纯数字的短哈希
  return {
    entry: environment.entry,
    isPr: ref.length < 7,
    name: packageName,
    ref: ref.toLowerCase(),
    repo,
    url: source,
  };
}

export function isRelease(version: unknown): version is string {
  return typeof version === 'string' && RELEASE_PATTERN.test(version);
}

export function isLibraryRelease(version: unknown, environment: Environment): version is string {
  if (isRelease(version)) return true;
  return typeof version === 'string' && Boolean(environment.runtimeVariants?.some(({ suffix }) => (
    version.endsWith(suffix) && isRelease(version.slice(0, -suffix.length))
  )));
}

export function isPkg(source: unknown, environment: Environment): source is string {
  return Boolean(parsePkg(source, environment));
}

function reviewLabel(sha: string | undefined, review?: ReviewContext) {
  if (!review) return;
  if (sha === review.headSha) return `PR #${review.number}`;
  if (sha === review.baseSha) return review.base;
}

export function versionLink(version: string, environment: Environment, review?: ReviewContext, prNumber?: number) {
  if (isLibraryRelease(version, environment)) {
    return {
      href: `https://www.npmjs.com/package/${environment.packageName}/v/${version}`,
      label: `${environment.packageName} ${version}`,
    };
  }

  const pkg = parsePkg(version, environment);
  if (!pkg) return;

  const repo = `https://github.com/${pkg.repo}`;

  if (pkg.isPr) {
    return {
      href: `${repo}/pull/${pkg.ref}`,
      label: `PR #${pkg.ref}`,
    };
  }

  if (prNumber) {
    return {
      href: `${repo}/pull/${prNumber}`,
      label: `PR #${prNumber} · ${pkg.ref.slice(0, 7)}`,
    };
  }
  return {
    href: `${repo}/commit/${pkg.ref}`,
    label: (reviewLabel(pkg.ref, review) ?? '提交') + ' · ' + pkg.ref.slice(0, 7),
  };
}

export function formatPkgLabel(source: string, environment: Environment, review?: ReviewContext, prNumber?: number) {
  const pkg = parsePkg(source, environment);
  if (!pkg) return source;

  const label = prNumber ? `PR #${prNumber}` : reviewLabel(pkg.ref, review);
  if (label) return `${label} · ${pkg.ref.slice(0, 7)}`;
  return pkg.isPr ? `PR ${pkg.ref}` : `Commit ${pkg.ref.slice(0, 7)}`;
}

export function compareReleases(a: string, b: string) {
  const [majorA, minorA, patchA] = a.split('-')[0].split('.').map(Number);
  const [majorB, minorB, patchB] = b.split('-')[0].split('.').map(Number);
  return (majorA - majorB) || (minorA - minorB) || (patchA - patchB);
}
