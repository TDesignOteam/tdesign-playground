import type { Environment } from './config';

export const MAX_EXTENSIONS = 12;

const RELEASE = /^(@?[\w-]+(?:\/[\w-]+)?)(?:@(latest|\d+\.\d+\.\d+))?$/;
const PREVIEW = /^https:\/\/pkg\.pr\.new\/(?:([\w-]+\/[\w-]+)\/)?(@?[\w-]+(?:\/[\w-]+)?)@(\d{1,6}|[a-f0-9]{7,40})$/;

export function parseExtension(source: unknown, environment: Environment) {
  if (typeof source !== 'string' || source.length > 180) return;

  const release = RELEASE.exec(source);
  const preview = PREVIEW.exec(source);
  const name = release?.[1] ?? preview?.[2];
  if (!name) return;

  const policy = environment.extension?.(name, preview?.[1]);
  if (!policy) return;

  const { repo, ...options } = policy;

  if (release) {
    const label = release[2] ?? 'latest';

    return {
      name,
      ...options,
      href: 'https://www.npmjs.com/package/' + name + (label === 'latest' ? '' : '/v/' + label),
      label,
      mutable: label === 'latest',
      path: name + '@' + label,
    };
  }

  if (!preview || !repo || (preview[1] && preview[1] !== repo)) return;

  const ref = preview[3];
  const isPr = ref.length < 7;

  return {
    name,
    ...options,
    href: 'https://github.com/' + repo + (isPr ? '/pull/' : '/commit/') + ref,
    label: isPr ? 'PR #' + ref : ref.slice(0, 7),
    mutable: isPr,
    path: 'pr/' + repo + '/' + name + '@' + ref,
    prNumber: isPr ? Number(ref) : undefined,
    repo,
  };
}

export function validExtensions(input: unknown, environment: Environment) {
  if (!Array.isArray(input) || input.length > MAX_EXTENSIONS) return false;

  const names = new Set(input.map(value => parseExtension(value, environment)?.name));
  return !names.has(undefined) && names.size === input.length;
}

export function extensionSource(source: string, environment: Environment) {
  const item = parseExtension(source, environment);
  if (!item) return source;
  return item.path.startsWith('pr/') ? 'https://pkg.pr.new/' + item.path.slice(3) : item.path;
}

export function toggleExtension(selected: string[], value: string, environment: Environment) {
  const item = parseExtension(value, environment);
  if (!item) return selected;

  const others = selected.filter(source => parseExtension(source, environment)?.name !== item.name);
  return selected.includes(value) ? others : [...others, value];
}

export function resolveExtensions(sources: string[], dependencies: string[], environment: Environment) {
  const selected = sources.flatMap((source) => {
    const item = parseExtension(source, environment);
    return item && dependencies.includes(item.name) ? [item] : [];
  });

  const missing = dependencies.find(name => name !== environment.icons?.name && environment.extension?.(name)
    && !selected.some(item => item.name === name));

  return {
    missing,
    selected,
  };
}
