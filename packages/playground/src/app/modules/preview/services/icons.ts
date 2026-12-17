import { fetchNpmFile } from './npm';

import type { Environment } from '@common/project';

const iconsCache = new Map<string, Promise<string>>();

async function loadLatestIcons(packageName: string, file: string) {
  // latest 标签的地址不变，跳过 HTTP 缓存才能读到新发布的稳定版
  const metadataResponse = await fetch(`https://registry.npmjs.org/${packageName}/latest`, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
  if (!metadataResponse.ok) throw new Error(`无法查询 ${packageName} 最新版（npm HTTP ${metadataResponse.status}）`);
  const metadata: unknown = await metadataResponse.json();

  if (!metadata || typeof metadata !== 'object'
    || !('name' in metadata) || metadata.name !== packageName
    || !('version' in metadata) || typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(metadata.version)) {
    throw new Error(`npm 未返回有效的 ${packageName} 稳定版本。`);
  }
  return fetchNpmFile(packageName, metadata.version, file);
}

export function loadPreviewIcons(environment: Environment, dependencies: readonly string[]): Promise<string | undefined> {
  if (!environment.icons) return Promise.resolve(undefined);

  const { name: packageName, file } = environment.icons;
  // 示例未引用图标包时不下载
  if (!dependencies.includes(packageName)) return Promise.resolve(undefined);

  const key = packageName + '/' + file;
  const cached = iconsCache.get(key);
  if (cached) return cached;

  const icons = loadLatestIcons(packageName, file).catch((error: unknown) => {
    iconsCache.delete(key);
    throw error;
  });

  iconsCache.set(key, icons);
  return icons;
}
