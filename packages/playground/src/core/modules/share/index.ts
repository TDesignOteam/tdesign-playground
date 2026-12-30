import { parseExtension, validExtensions } from '@playground/common/extensions';
import { RUNTIMES } from '@playground/common/framework';
import { isRecording, replayTargets } from '@playground/common/record';
import { isThemeMode } from '@playground/common/theme';
import { isLibraryRelease, isRelease, isRuntimePair, isSupportedRuntime, parsePkg } from '@playground/core/modules/preview/utils';
import { MAX_PANELS } from '@playground/core/modules/workspace/constants';

import type { Environment } from '@playground/common/config';
import type { Recording } from '@playground/common/record';
import type { PanelConfig, ReviewContext } from '@playground/core/modules/workspace/types';
import type { ShareContent, ShareResult, ShareSnapshot } from './types';

export type { ShareContent, ShareResult, ShareSnapshot } from './types';

export class ShareSizeError extends Error {}

const SHARE_PREFIX = '#share=2.';
const MAX_PAYLOAD_BYTES = 48 * 1024;
const MAX_JSON_BYTES = 256 * 1024;

const JSON_TOO_LARGE = '源码和配置超过 256 KiB，请精简后再分享。';
const INVALID_LINK = '分享数据损坏或超出大小限制，请重新获取链接。';

const packageList = new Intl.ListFormat('zh-CN');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPrNumber(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 999999;
}

function isPanel(value: unknown, environment: Environment): value is PanelConfig {
  if (!isRecord(value)) return false;

  const { extensionPrNumbers, extensions, id, prNumber, runtimeVersion, version } = value;

  if (value.iconVersion !== undefined && (!environment.icons || !isRelease(value.iconVersion))) {
    return false;
  }

  if (runtimeVersion !== undefined && !isSupportedRuntime(runtimeVersion, environment)) {
    return false;
  }

  if (extensions !== undefined && !validExtensions(extensions, environment)) return false;

  if (extensionPrNumbers !== undefined) {
    if (!isRecord(extensionPrNumbers) || !Array.isArray(extensions)) return false;

    for (const [source, number] of Object.entries(extensionPrNumbers)) {
      if (!extensions.includes(source) || !isPrNumber(number)) return false;

      const item = parseExtension(source, environment);
      if (!item || !('repo' in item) || item.mutable) return false;
    }
  }

  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || id > 0x7fffffff
    || typeof version !== 'string' || version.length > 128) return false;

  const pkg = parsePkg(version, environment);

  if (prNumber !== undefined) {
    return Boolean(pkg && !pkg.isPr) && isPrNumber(prNumber);
  }

  if (isLibraryRelease(version, environment)) {
    return isRuntimePair(version, typeof runtimeVersion === 'string' ? runtimeVersion : RUNTIMES[environment.framework].version, environment);
  }
  return version === 'latest' || Boolean(pkg);
}

function isReview(value: unknown, environment: Environment): value is ReviewContext {
  if (!isRecord(value)) return false;

  const { base, baseSha, headSha, number, repo, title } = value;

  return repo === environment.repository
    && typeof number === 'number' && Number.isSafeInteger(number) && number > 0
    && typeof title === 'string' && title.trim().length > 0 && title.length <= 256
    && typeof base === 'string' && /^[\p{L}\p{M}\p{N}._/-]{1,255}$/u.test(base)
    && typeof baseSha === 'string' && /^[0-9a-f]{40}$/.test(baseSha)
    && typeof headSha === 'string' && /^[0-9a-f]{40}$/.test(headSha) && baseSha !== headSha;
}

/**
 * 校验分享数据所属环境、面板配置以及录制目标的有效性
 */
function isSnapshot(value: unknown, environment: Environment): value is Omit<ShareSnapshot, 'recording'> {
  if (!isRecord(value) || value.framework !== environment.framework) return false;
  if (value.review !== undefined && !isReview(value.review, environment)) return false;

  const { panels, primaryId, source, syncEnabled, theme, visualDiff } = value;

  if (typeof source !== 'string' || !Array.isArray(panels) || !panels.length || panels.length > MAX_PANELS
    || !panels.every(panel => isPanel(panel, environment))) return false;

  const ids = new Set(panels.map(panel => panel.id));

  return ids.size === panels.length && typeof primaryId === 'number' && ids.has(primaryId)
    && typeof syncEnabled === 'boolean' && typeof visualDiff === 'boolean' && isThemeMode(theme);
}

function canReplay(recording: unknown, panels: PanelConfig[], environment: Environment): recording is Recording {
  if (!isRecording(recording, new Set(panels.map(panel => panel.id)))) return false;

  const targets = replayTargets(recording, panels.map(panel => panel.id));

  return panels.every((panel) => {
    if (!targets.includes(panel.id)) return true;
    if (panel.version === 'latest' || parsePkg(panel.version, environment)?.isPr) return false;
    return !panel.extensions?.some(source => parseExtension(source, environment)?.mutable);
  });
}

export function panelLimitMessage(count: number) {
  return count > MAX_PANELS ? `当前有 ${count} 个面板，最多可分享 ${MAX_PANELS} 个面板。` : null;
}

/**
 * 汇总分享链接中本次锁定的依赖类型
 */
export function pinnedVersionMessage(selected: PanelConfig[], pinned: PanelConfig[], environment: Environment) {
  let hasPreview = false;
  let hasExtensions = false;
  let hasIcons = false;

  for (const [index, panel] of pinned.entries()) {
    const original = selected[index];
    if (panel.version !== original.version) hasPreview = true;
    if (panel.iconVersion !== original.iconVersion) hasIcons = true;

    for (const [position, source] of (panel.extensions ?? []).entries()) {
      if (source === original.extensions?.[position]) continue;

      // 手动选用的图标包通过扩展列表加载
      if (environment.icons && parseExtension(source, environment)?.name === environment.icons.name) {
        hasIcons = true;
      } else {
        hasExtensions = true;
      }
    }
  }

  const names = [];
  if (hasPreview) names.push('测试包');
  if (hasExtensions) names.push('扩展包');
  if (hasIcons) names.push('图标包');
  if (names.length) return `锁定本次加载的${packageList.format(names)}版本`;
}

export async function createShareUrl(snapshot: ShareSnapshot, environment: Environment, pageUrl: string) {
  const limit = panelLimitMessage(snapshot.panels.length);
  if (limit) throw new Error(limit);
  if (snapshot.panels.some(panel => panel.version === 'latest')) throw new Error('请等待版本解析完成后再分享。');
  if (!isSnapshot(snapshot, environment)) throw new Error('面板配置无效，请检查所选版本。');
  if (snapshot.recording !== undefined && !canReplay(snapshot.recording, snapshot.panels, environment)) {
    throw new Error('请确认录制目标和版本已固定。');
  }

  if (snapshot.source.length > MAX_JSON_BYTES) throw new ShareSizeError(JSON_TOO_LARGE);
  const panels = snapshot.panels.map(({ extensionPrNumbers, extensions, iconVersion, id, prNumber, runtimeVersion, version }) => ({
    extensionPrNumbers,
    extensions,
    iconVersion,
    id,
    prNumber,
    runtimeVersion,
    version,
  }));

  try {
    return await encodeShareUrl({
      ...snapshot,
      panels,
    }, pageUrl);
  } catch (error) {
    // 链接接近上限时优先保留操作，省略可选的指针轨迹
    if (!(error instanceof ShareSizeError) || !snapshot.recording?.trail?.length) throw error;
    return encodeShareUrl({
      ...snapshot,
      panels,
      recording: {
        ...snapshot.recording,
        trail: undefined,
      },
    }, pageUrl);
  }
}

async function encodeShareUrl(snapshot: ShareSnapshot, pageUrl: string) {
  const json = new TextEncoder().encode(JSON.stringify(snapshot));
  if (json.length > MAX_JSON_BYTES) throw new ShareSizeError(JSON_TOO_LARGE);
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (bytes.length > MAX_PAYLOAD_BYTES) throw new ShareSizeError('生成的链接过长，请精简源码后再试。');
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const url = new URL(pageUrl);
  url.search = '';
  url.hash = SHARE_PREFIX + encoded;
  return url.href;
}

export async function createShareContent(snapshot: ShareSnapshot, environment: Environment, pageUrl: string, projectName: string): Promise<ShareContent> {
  const url = await createShareUrl(snapshot, environment, pageUrl);
  const badgeUrl = new URL('badge.svg', pageUrl).href;
  const label = `Open in ${projectName} Playground`;
  const alt = label.replace(/[\\[\]]/g, '\\$&');

  return {
    badgeUrl,
    label,
    markdown: `[![${alt}](${badgeUrl})](${url})`,
    url,
  };
}

async function decompressJson(bytes: Uint8Array<ArrayBuffer>) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let json = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return json + decoder.decode();

      length += value.length;
      if (length > MAX_JSON_BYTES) throw new Error('分享内容解压后过大。');
      json += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

export async function parseShare(hash: string, environments: Environment[], requestedFramework: string | null = null): Promise<ShareResult> {
  if (hash.length > SHARE_PREFIX.length + MAX_PAYLOAD_BYTES * 4 / 3) return { error: INVALID_LINK };

  const match = /^#share=2\.([A-Za-z0-9_-]+)$/.exec(hash);
  if (!match) return { error: '不支持此分享格式，请重新生成链接。' };

  const [, encoded] = match;

  let data: unknown;

  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    data = JSON.parse(await decompressJson(bytes));
  } catch {
    return { error: INVALID_LINK };
  }

  if (!isRecord(data)) return { error: INVALID_LINK };

  if (!Object.hasOwn(data, 'framework')) {
    if (typeof data.source !== 'string') return { error: INVALID_LINK };

    let framework = requestedFramework;

    if (framework === null) {
      try {
        const { inferFramework } = await import('./framework');
        framework = inferFramework(data.source, environments) ?? null;
      } catch {
        return { error: '无法解析源码框架，请检查源码或在链接中指定 framework。' };
      }
    }

    if (framework === null) {
      return { error: '无法确定源码框架，请在链接中指定 framework=react、framework=vue 或 framework=vue-next。' };
    }

    data.framework = framework;
  }

  if (typeof data.framework !== 'string' || !data.framework) return { error: '分享数据缺少运行框架。' };

  const environment = environments.find(item => item.framework === data.framework);
  if (!environment) return { error: '当前项目不支持分享链接中的框架。' };

  // 录制是可选附件，失效时仍允许查看源码并手动运行
  const { recording, ...snapshot } = data;
  if (!isSnapshot(snapshot, environment)) return { error: '分享配置无效，请检查面板版本和关联信息。' };

  if (recording !== undefined) {
    if (!canReplay(recording, snapshot.panels, environment)) {
      return {
        environment,
        snapshot,
        warning: '录制无效或版本未固定，无法自动复现，请手动运行。',
      };
    }
    return {
      environment,
      snapshot: {
        ...snapshot,
        recording,
      },
    };
  }
  return {
    environment,
    snapshot,
  };
}
