import { assetEntry, createAssetCache } from './assets';
import { fetchNpmFile } from './npm';
import { getFileText } from './resource';

import type { Environment } from '../../../../common/config';

type Icons = {
  script: string;
  version: string;
};

const iconsCache = createAssetCache<Icons>(6);

async function latestVersion(packageName: string, signal: AbortSignal) {
  // latest 标签的地址不变，跳过 HTTP 缓存才能读到新发布的稳定版
  const metadataResponse = await fetch(`https://registry.npmjs.org/${packageName}/latest`, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });

  if (!metadataResponse.ok) {
    throw new Error(`无法查询 ${packageName} 最新版（npm HTTP ${metadataResponse.status}）`);
  }

  const metadata: unknown = JSON.parse(await getFileText(metadataResponse, 'package.json', packageName + '@latest'));

  if (!metadata || typeof metadata !== 'object'
    || !('name' in metadata) || metadata.name !== packageName
    || !('version' in metadata) || typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(metadata.version)) {
    throw new Error(`npm 未返回有效的 ${packageName} 稳定版本。`);
  }
  return metadata.version;
}

export function loadPreviewIcons(environment: Environment, dependencies: readonly string[], pinned?: string, refreshId = 0, signal?: AbortSignal): Promise<Icons | undefined> {
  if (!environment.icons) return Promise.resolve(undefined);

  const { file, name: packageName } = environment.icons;
  // 示例未引用图标包时不下载
  if (!dependencies.includes(packageName)) return Promise.resolve(undefined);

  const key = packageName + '@' + (pinned ?? 'latest') + '/' + file;

  return iconsCache(key, pinned ? 0 : refreshId, async (shared) => {
    const version = pinned ?? await latestVersion(packageName, shared);
    const script = await fetchNpmFile(packageName, version, file, shared);

    return assetEntry({
      script,
      version,
    }, !pinned);
  }, signal);
}
