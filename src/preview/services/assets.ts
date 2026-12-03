import { isPrPackage, isRelease, MIN_RELEASE_VERSION } from '../utils';
import { loadPrPackage } from './package';

import type { PreviewAssets } from '../../common/protocol';

const CDN_BASE_URL = 'https://cdn.jsdelivr.net/npm/tdesign-react';
const assetsCache = new Map<string, Promise<PreviewAssets>>();

async function fetchAsset(version: string, file: string) {
  const response = await fetch(`${CDN_BASE_URL}@${version}/dist/${file}`, {
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`${file}（HTTP ${response.status}）`);
  const servedVersion = response.headers.get('x-jsd-version');
  if (servedVersion && servedVersion !== version) throw new Error(`${file} 返回了 ${servedVersion}`);
  return response.text();
}

export function loadPreviewAssets(version: string, refreshPrPackage = false): Promise<PreviewAssets> {
  if (isPrPackage(version)) return loadPrPackage(version, refreshPrPackage);
  if (!isRelease(version)) return Promise.reject(new Error(`请选择 ${MIN_RELEASE_VERSION} 及以上的稳定版本。`));

  const cached = assetsCache.get(version);
  if (cached) return cached;

  const assets = Promise.all([
    fetchAsset(version, 'tdesign.min.js'),
    fetchAsset(version, 'tdesign.min.css'),
  ]).then(([library, css]) => ({ version, library, css })).catch((error) => {
    if (assetsCache.get(version) === assets) assetsCache.delete(version);
    throw error;
  });

  // 仅缓存最近使用的版本，限制重复运行时保留的组件库数量
  if (assetsCache.size >= 6) {
    const oldest = assetsCache.keys().next().value;
    if (oldest !== undefined) assetsCache.delete(oldest);
  }
  assetsCache.set(version, assets);
  return assets;
}
