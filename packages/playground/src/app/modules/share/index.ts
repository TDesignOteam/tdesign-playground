import { formatPkgLabel, isPkg, isRelease } from '@app/modules/preview/utils';
import { parseExtension, validExtensions } from '@common/extensions';
import { isRecording } from '@common/recording';
import { isThemeMode } from '@common/theme';

import type { ReviewContext } from '@app/store/workspace';
import type { Environment } from '@common/project';
import type { ShareContent, SharePanel, ShareResult, ShareSnapshot } from './types';

export type { ShareContent, SharePanel, ShareResult, ShareSnapshot } from './types';

export class ShareSizeError extends Error {}

const SHARE_PREFIX = '#share=';
const MAX_PAYLOAD_BYTES = 48 * 1024;
const MAX_JSON_BYTES = 256 * 1024;

export const MAX_PANELS = 4;

const INVALID_LINK = '链接无效或超出限制，已载入默认示例。';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPanel(value: unknown, environment: Environment): value is SharePanel {
  if (!isRecord(value)) return false;

  const { id, version, extensions } = value;
  if (value.iconVersion !== undefined && (!environment.icons || !isRelease(value.iconVersion))) return false;
  if (extensions !== undefined && !validExtensions(extensions, environment)) return false;
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || id > 0x7fffffff
    || typeof version !== 'string' || version.length > 128) return false;
  if (isRelease(version)) return true;
  return isPkg(version, environment);
}

function isReview(value: unknown, environment: Environment): value is ReviewContext {
  if (!isRecord(value)) return false;

  const { repo, number, title, base, baseSha, headSha } = value;

  return repo === environment.repository
    && typeof number === 'number' && Number.isSafeInteger(number) && number > 0
    && typeof title === 'string' && title.trim().length > 0 && title.length <= 256
    && typeof base === 'string' && /^[\p{L}\p{M}\p{N}._/-]{1,255}$/u.test(base)
    && typeof baseSha === 'string' && /^[0-9a-f]{40}$/.test(baseSha)
    && typeof headSha === 'string' && /^[0-9a-f]{40}$/.test(headSha) && baseSha !== headSha;
}

function isSnapshot(value: unknown, environment: Environment): value is ShareSnapshot {
  if (!isRecord(value)) return false;
  if (value.review !== undefined && !isReview(value.review, environment)) return false;

  const { source, panels, primaryId, syncEnabled, visualDiff, theme } = value;

  if (typeof source !== 'string' || !Array.isArray(panels) || !panels.length || panels.length > MAX_PANELS
    || !panels.every(panel => isPanel(panel, environment))) return false;

  const ids = new Set(panels.map(panel => panel.id));

  return (value.recording === undefined || isRecording(value.recording, ids)) && ids.size === panels.length && typeof primaryId === 'number' && ids.has(primaryId)
    && typeof syncEnabled === 'boolean' && typeof visualDiff === 'boolean' && isThemeMode(theme);
}

export async function createShareUrl(snapshot: ShareSnapshot, environment: Environment, pageUrl: string) {
  if (snapshot.panels.length > MAX_PANELS) throw new Error(`每条链接最多分享 ${MAX_PANELS} 个面板。`);
  if (!isSnapshot(snapshot, environment)) throw new Error('面板配置无效，请检查所选版本。');
  const tooLarge = '源码和配置超过 256 KiB，请精简后再分享。';
  if (snapshot.source.length > MAX_JSON_BYTES) throw new ShareSizeError(tooLarge);
  let bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (bytes.length > MAX_JSON_BYTES) throw new ShareSizeError(tooLarge);
  let format = 1;

  // 压缩后更短时使用压缩格式，否则保留原始 JSON
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());

    if (compressed.length < bytes.length) {
      bytes = compressed;
      format = 2;
    }
  }

  if (bytes.length > MAX_PAYLOAD_BYTES) throw new ShareSizeError('生成的链接过长，请精简源码后再试。');
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const url = new URL(pageUrl);
  // 仅从通过校验的分享内容生成关联参数
  url.search = '';
  url.searchParams.set('framework', environment.framework);
  if (snapshot.review) url.searchParams.set('pr', String(snapshot.review.number));
  url.hash = `${SHARE_PREFIX}${format}.${encoded}`;
  return url.href;
}

function encodeBadgeText(text: string) {
  // 徽章文本先转义连字符和下划线，再编码 URL 特殊字符
  return encodeURIComponent(text.replace(/_/g, '__').replace(/-/g, '--'));
}

export async function createShareContent(snapshot: ShareSnapshot, environment: Environment, pageUrl: string): Promise<ShareContent> {
  const url = await createShareUrl(snapshot, environment, pageUrl);
  const versions = snapshot.panels.map((panel) => {
    const version = formatPkgLabel(panel.version, environment, snapshot.review);
    const labels = panel.extensions?.map((source) => {
      const item = parseExtension(source, environment);
      return item && item.title + ' ' + item.label;
    });
    return [version, ...(labels ?? [])].join(' + ');
  }).join(' / ');
  const title = `${environment.packageName.replaceAll('-', ' ').toUpperCase()} DEMO`;
  const label = `${title}（${versions}）`;
  const logo = environment.framework === 'react' ? 'logo=react&logoColor=61DAFB' : 'logo=vuedotjs&logoColor=4FC08D';
  const badgeUrl = `https://img.shields.io/badge/${encodeBadgeText(title)}-${encodeBadgeText(versions)}-0052D9?style=for-the-badge&${logo}&labelColor=20232A`;
  return { badgeUrl, label, markdown: `[![${label}](${badgeUrl})](${url})`, url };
}

export function shareHash(hash: string) {
  return hash.startsWith(SHARE_PREFIX) ? hash : '';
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

export async function parseShare(hash: string, environment: Environment | undefined): Promise<ShareResult> {
  if (!shareHash(hash)) return {};
  if (!environment) return { error: INVALID_LINK };
  // 按 Base64 展开后的上限估算哈希长度，先于解码拒绝超限链接
  if (hash.length > SHARE_PREFIX.length + 2 + MAX_PAYLOAD_BYTES * 4 / 3) return { error: INVALID_LINK };

  const match = /^#share=([12])\.([A-Za-z0-9_-]+)$/.exec(hash);
  if (!match) return { error: INVALID_LINK };

  try {
    const binary = atob(match[2].replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const json = match[1] === '2' ? await decompressJson(bytes) : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const data: unknown = JSON.parse(json);
    if (isSnapshot(data, environment)) return { snapshot: data };
  } catch {
    // 链接截断或格式无效时，禁止使用不完整的分享状态初始化工作区
  }
  return { error: INVALID_LINK };
}
