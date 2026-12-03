let iconsCache: Promise<string> | undefined;

async function loadLatestIcons(): Promise<string> {
  const metadataResponse = await fetch('https://registry.npmjs.org/tdesign-icons-react/latest', {
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  if (!metadataResponse.ok) throw new Error(`无法查询 tdesign-icons-react 最新版（npm HTTP ${metadataResponse.status}）`);
  const metadata: unknown = await metadataResponse.json();
  if (!metadata || typeof metadata !== 'object'
    || !('name' in metadata) || metadata.name !== 'tdesign-icons-react'
    || !('version' in metadata) || typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(metadata.version)) {
    throw new Error('npm 未返回有效的 tdesign-icons-react 稳定版本。');
  }

  const response = await fetch(`https://cdn.jsdelivr.net/npm/tdesign-icons-react@${metadata.version}/dist/index.min.js`, {
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`tdesign-icons-react@${metadata.version}（HTTP ${response.status}）`);

  const servedVersion = response.headers.get('x-jsd-version');
  if (servedVersion && servedVersion !== metadata.version) {
    throw new Error(`tdesign-icons-react 请求 ${metadata.version}，CDN 返回了 ${servedVersion}。`);
  }
  return response.text();
}

export function loadPreviewIcons(dependencies: readonly string[]): Promise<string | undefined> {
  if (!dependencies.includes('tdesign-icons-react')) return Promise.resolve(undefined);
  if (iconsCache) return iconsCache;

  iconsCache = loadLatestIcons().catch((error) => {
    iconsCache = undefined;
    throw error;
  });
  return iconsCache;
}
