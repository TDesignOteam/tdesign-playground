import { getFileText } from './resource';

import type { PreviewLibrary } from '@playground/common/protocol';
import type { PkgSource } from '../utils';

async function fetchFile(base: string, file: string, kind: 'library.js' | 'library.css' | 'package.json', abort?: AbortSignal, query = '?raw', isPr = false) {
  const timeout = AbortSignal.timeout(25_000);
  const signal = abort ? AbortSignal.any([timeout, abort]) : timeout;

  try {
    const response = await fetch(`${base}/${file}${query}`, {
      cache: isPr ? 'no-store' : 'default',
      credentials: 'omit',
      redirect: isPr ? 'follow' : 'error',
      signal,
    });
    const text = await getFileText(response, kind, base + '/' + file);

    return {
      text,
      url: response.url,
    };
  } catch (error) {
    if (timeout.aborted) throw new Error(`从 esm.sh 加载 ${file} 超时。`, { cause: error });
    throw error;
  }
}

export async function resolvePreviewPackage(path: string, name: string, refresh: boolean, signal?: AbortSignal) {
  const base = 'https://esm.sh/' + path.slice(0, path.lastIndexOf('@') + 1);
  const ref = path.slice(path.lastIndexOf('@') + 1);
  const isPr = ref.length < 7;
  // 手动刷新时重新查询 PR 对应的提交，避免复用已缓存的重定向
  const query = isPr && refresh ? `?raw&t=${Date.now()}` : '?raw';
  const manifest = await fetchFile(base + ref, 'package.json', 'package.json', signal, query, isPr);
  const commit = /@([a-f0-9]{7,40})\/package\.json\?/.exec(manifest.url)?.[1];

  if (!commit || (!isPr && !commit.startsWith(ref)) || manifest.url !== `${base}${commit}/package.json${query}`) {
    throw new Error(`esm.sh 未返回 ${name} 的有效提交地址。`);
  }

  const metadata: unknown = JSON.parse(manifest.text);

  if (!metadata || typeof metadata !== 'object' || !('name' in metadata) || metadata.name !== name
    || !('version' in metadata) || typeof metadata.version !== 'string' || !metadata.version) {
    throw new Error(`请使用 ${name} 的有效测试包。`);
  }
  return {
    commit,
    version: metadata.version,
  };
}

export async function fetchPkgAssets({ entry, name, ref, repo }: PkgSource, refresh: boolean, signal?: AbortSignal): Promise<PreviewLibrary> {
  const base = `https://esm.sh/pr/${repo}/${name}@`;
  const { commit, version } = await resolvePreviewPackage('pr/' + repo + '/' + name + '@' + ref, name, refresh, signal);
  // 使用同一提交的原始构建产物，避免 PR 更新导致脚本与样式版本不一致
  const [library, libraryCss] = await Promise.all([
    fetchFile(base + commit, entry.script, 'library.js', signal),
    fetchFile(base + commit, entry.style, 'library.css', signal),
  ]);

  return {
    library: library.text,
    libraryCss: libraryCss.text,
    pkgCommit: commit,
    version,
  };
}
