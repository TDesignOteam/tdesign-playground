export async function fetchNpmFile(packageName: string, version: string, file: string, local = false) {
  const source = `${packageName}@${version}/${file}`;
  const base = local ? `${import.meta.env.BASE_URL}vendor/` : 'https://cdn.jsdelivr.net/npm/';
  const response = await fetch(`${base}${source}`, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`${source}（HTTP ${response.status}）`);

  const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  const expected = file.endsWith('.css') ? ['text/css'] : ['application/javascript', 'text/javascript'];
  if (!mime || !expected.includes(mime)) throw new Error(`${source} 返回的文件类型不正确`);

  // CDN 可能返回其它版本，与请求版本不一致时拒绝使用
  const servedVersion = response.headers.get('x-jsd-version');
  if (servedVersion && servedVersion !== version) throw new Error(`${source} 返回了 ${servedVersion}`);
  return response.text();
}
