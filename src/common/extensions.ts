import type { Framework } from './framework';

export const MAX_EXTENSIONS = 12;

const RELEASE = /^(@?[\w-]+(?:\/[\w-]+)?)(?:@(latest|\d+\.\d+\.\d+))?$/;
const PREVIEW = /^https:\/\/pkg\.pr\.new\/(?:(Tencent\/tdesign-[a-z0-9-]+|TDesignOteam\/tdesign-[a-z0-9-]+)\/)?(@?[\w-]+(?:\/[\w-]+)?)@(\d{1,6}|[a-f0-9]{7,40})$/;

function chatPackage(framework: Framework) {
  if (framework !== 'vue') return '@tdesign-' + framework + '/chat';
}

export function extensionNames(framework: Framework) {
  const chat = chatPackage(framework);
  return ['tdesign-icons-' + framework, ...(chat ? [chat] : []), '@tdesign/*'];
}

export function parseExtension(source: unknown, framework: Framework) {
  if (typeof source !== 'string' || source.length > 180) return;

  const release = RELEASE.exec(source);
  const preview = PREVIEW.exec(source);
  const name = release?.[1] ?? preview?.[2];
  if (!name) return;

  let repo: string | undefined;
  let title: string;

  if (name === chatPackage(framework)) {
    repo = 'Tencent/tdesign-' + framework;
    title = 'Chat';
  } else if (name === 'tdesign-icons-' + framework) {
    repo = 'Tencent/tdesign-icons';
    title = 'Icons';
  } else if (/^@tdesign\/[a-z0-9][a-z0-9_-]*$/.test(name)) {
    title = name.slice('@tdesign/'.length);
    repo = /^web-components(?:-chat)?$/.test(title) ? 'TDesignOteam/tdesign-web-components' : preview?.[1];
  } else {
    return;
  }

  if (release) {
    const label = release[2] ?? 'latest';

    return {
      name,
      title,
      label,
      mutable: label === 'latest',
      path: name + '@' + label,
      href: 'https://www.npmjs.com/package/' + name + (label === 'latest' ? '' : '/v/' + label),
    };
  }

  if (!preview || !repo || (preview[1] && preview[1] !== repo)) return;

  const ref = preview[3];
  const isPr = ref.length < 7;

  return {
    name,
    title,
    href: 'https://github.com/' + repo + (isPr ? '/pull/' : '/commit/') + ref,
    mutable: isPr,
    label: isPr ? 'PR #' + ref : ref.slice(0, 7),
    path: 'pr/' + repo + '/' + name + '@' + ref,
  };
}

export function validExtensions(input: unknown, framework: Framework) {
  if (!Array.isArray(input) || input.length > MAX_EXTENSIONS) return false;

  const names = new Set(input.map(value => parseExtension(value, framework)?.name));
  return !names.has(undefined) && names.size === input.length;
}

export function extensionSource(source: string, framework: Framework) {
  const item = parseExtension(source, framework);
  if (!item) return source;
  return item.path.startsWith('pr/') ? 'https://pkg.pr.new/' + item.path.slice(3) : item.path;
}

export function toggleExtension(selected: string[], value: string, framework: Framework) {
  const item = parseExtension(value, framework);
  if (!item) return selected;

  const others = selected.filter(source => parseExtension(source, framework)?.name !== item.name);
  return selected.includes(value) ? others : [...others, value];
}

export function resolveExtensions(sources: string[], dependencies: string[], framework: Framework) {
  const selected = sources.flatMap((source) => {
    const item = parseExtension(source, framework);
    return item && dependencies.includes(item.name) ? [item] : [];
  });

  const missing = dependencies.find(name => (name === chatPackage(framework) || name.startsWith('@tdesign/'))
    && !selected.some(item => item.name === name));
  return { selected, missing };
}
