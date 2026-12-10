import { iconsPackage } from '../../../../common/framework';
import { fetchNpmFile } from './npm';

import type { Framework } from '../../../../common/framework';

const iconsCache = new Map<string, Promise<string>>();

async function loadLatestIcons(packageName: string) {
  const metadataResponse = await fetch(`https://registry.npmjs.org/${packageName}/latest`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  if (!metadataResponse.ok) throw new Error(`无法查询 ${packageName} 最新版（npm HTTP ${metadataResponse.status}）`);
  const metadata: unknown = await metadataResponse.json();
  if (!metadata || typeof metadata !== 'object'
    || !('name' in metadata) || metadata.name !== packageName
    || !('version' in metadata) || typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(metadata.version)) {
    throw new Error(`npm 未返回有效的 ${packageName} 稳定版本。`);
  }
  return fetchNpmFile(packageName, metadata.version, 'dist/index.min.js');
}

export function loadPreviewIcons(framework: Framework, dependencies: readonly string[]): Promise<string | undefined> {
  const packageName = iconsPackage(framework);
  if (!dependencies.includes(packageName)) return Promise.resolve(undefined);
  const cached = iconsCache.get(packageName);
  if (cached) return cached;

  const icons = loadLatestIcons(packageName).catch((error: unknown) => {
    iconsCache.delete(packageName);
    throw error;
  });
  iconsCache.set(packageName, icons);
  return icons;
}
