import type { PreviewAssets } from '@common/protocol';
import type { PkgSource } from '../utils';

const FILE_LIMITS = {
  'entry.mjs': 256 * 1024,
  'extension.bundle.mjs': 10 * 1024 * 1024,
  'extension.css': 2 * 1024 * 1024,
  'package.json': 256 * 1024,
  'library.js': 8 * 1024 * 1024,
  'library.css': 4 * 1024 * 1024,
};

export async function getFileText(response: Response, file: keyof typeof FILE_LIMITS) {
  if (!response.ok) throw new Error(`esm.sh 加载 ${file} 失败（HTTP ${response.status}）。`);
  if (response.headers.get('content-type')?.startsWith('text/html')) {
    throw new Error(`esm.sh 未返回有效的 ${file}。`);
  }

  if (!response.body) throw new Error(`${file} 内容为空。`);

  // CDN 可能压缩响应，按浏览器解压后的实际字节数限制文件大小
  let size = 0;
  const limit = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      size += chunk.length;
      if (size > FILE_LIMITS[file]) throw new Error(`${file} 的大小超出预览限制。`);
      controller.enqueue(chunk);
    },
  });
  const text = await new Response(response.body.pipeThrough(limit)).text();
  if (!text) throw new Error(`${file} 内容为空。`);
  return text;
}

async function fetchFile(base: string, file: string, kind: keyof typeof FILE_LIMITS, query = '?raw', isPr = false, abort?: AbortSignal) {
  const timeout = AbortSignal.timeout(25_000);
  const signal = abort ? AbortSignal.any([timeout, abort]) : timeout;

  try {
    const response = await fetch(`${base}/${file}${query}`, {
      cache: isPr ? 'no-store' : 'default',
      credentials: 'omit',
      redirect: isPr ? 'follow' : 'error',
      signal,
    });
    const text = await getFileText(response, kind);
    return { text, url: response.url };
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
  const manifest = await fetchFile(base + ref, 'package.json', 'package.json', query, isPr, signal);
  const commit = /@([a-f0-9]{7,40})\/package\.json\?/.exec(manifest.url)?.[1];

  if (!commit || (!isPr && !commit.startsWith(ref)) || manifest.url !== `${base}${commit}/package.json${query}`) {
    throw new Error(`esm.sh 未返回 ${name} 的有效提交地址。`);
  }

  const metadata: unknown = JSON.parse(manifest.text);

  if (!metadata || typeof metadata !== 'object' || !('name' in metadata) || metadata.name !== name
    || !('version' in metadata) || typeof metadata.version !== 'string' || !metadata.version) {
    throw new Error(`请使用 ${name} 的有效测试包。`);
  }
  return { commit, version: metadata.version };
}

export async function fetchPkgAssets({ name, ref, repo, entry }: PkgSource, refresh: boolean): Promise<PreviewAssets> {
  const base = `https://esm.sh/pr/${repo}/${name}@`;
  const { commit, version } = await resolvePreviewPackage('pr/' + repo + '/' + name + '@' + ref, name, refresh);
  // 使用同一提交的原始构建产物，避免 PR 更新导致脚本与样式版本不一致
  const [library, libraryCss] = await Promise.all([
    fetchFile(base + commit, entry.script, 'library.js'),
    fetchFile(base + commit, entry.style, 'library.css'),
  ]);
  return { pkgCommit: commit, version, library: library.text, libraryCss: libraryCss.text };
}
