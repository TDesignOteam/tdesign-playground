import { getFileText } from './resource.ts';

export async function fetchNpmFile(packageName: string, version: string, file: string, signal?: AbortSignal, local = false) {
  const source = `${packageName}@${version}/${file}`;
  const base = local ? `${import.meta.env.BASE_URL}vendor/` : 'https://cdn.jsdelivr.net/npm/';
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(`${base}${source}`, {
    credentials: 'omit',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`${source}（HTTP ${response.status}）`);

  // CDN 可能返回其它版本，与请求版本不一致时拒绝使用
  const servedVersion = response.headers.get('x-jsd-version');
  if (servedVersion && servedVersion !== version) throw new Error(`${source} 返回了 ${servedVersion}`);
  return getFileText(response, file.endsWith('.css') ? 'library.css' : 'library.js');
}
