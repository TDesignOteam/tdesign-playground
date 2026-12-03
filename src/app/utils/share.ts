import { isThemeMode } from '../../common/theme';
import { isPrPackage, isRelease, sourceLabel } from '../../preview/utils';

import type { ShareContent, SharePanel, ShareResult, ShareSnapshot } from '../types';

const SHARE_PREFIX = '#share=';
const MAX_PAYLOAD_BYTES = 48 * 1024;
const MAX_JSON_BYTES = 256 * 1024;
const MAX_PANELS = 16;
const INVALID_LINK = '分享链接无效或超出限制，已载入默认示例。';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPanel(value: unknown): value is SharePanel {
  if (!isRecord(value)) return false;
  const { id, version } = value;
  return typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 0x7fffffff
    && typeof version === 'string' && version.length <= 128 && (isRelease(version) || isPrPackage(version));
}

function isSnapshot(value: unknown): value is ShareSnapshot {
  if (!isRecord(value)) return false;
  const { source, panels, primaryId, syncEnabled, visualDiff, theme } = value;
  if (typeof source !== 'string' || !Array.isArray(panels) || !panels.length || panels.length > MAX_PANELS
    || !panels.every(isPanel)) return false;
  const ids = new Set(panels.map(panel => panel.id));
  return ids.size === panels.length && typeof primaryId === 'number' && ids.has(primaryId)
    && typeof syncEnabled === 'boolean' && typeof visualDiff === 'boolean' && isThemeMode(theme);
}

async function createShareUrl(snapshot: ShareSnapshot, pageUrl: string) {
  if (snapshot.panels.length > MAX_PANELS) throw new Error(`每条链接最多分享 ${MAX_PANELS} 个面板。`);
  if (!isSnapshot(snapshot)) throw new Error('面板配置无效，请检查所选版本。');
  const tooLarge = '源码和配置超过 256 KiB，请精简后再分享。';
  if (snapshot.source.length > MAX_JSON_BYTES) throw new Error(tooLarge);
  let bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (bytes.length > MAX_JSON_BYTES) throw new Error(tooLarge);
  let format = 1;
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    if (compressed.length < bytes.length) {
      bytes = compressed;
      format = 2;
    }
  }
  if (bytes.length > MAX_PAYLOAD_BYTES) throw new Error('生成的分享链接过长，请精简源码后再试。');
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const url = new URL(pageUrl);
  url.search = '';
  url.hash = `${SHARE_PREFIX}${format}.${encoded}`;
  return url.href;
}

export async function createShareContent(snapshot: ShareSnapshot, pageUrl: string): Promise<ShareContent> {
  const url = await createShareUrl(snapshot, pageUrl);
  const versions = snapshot.panels.map(panel => sourceLabel(panel.version)).join(' / ');
  const label = `TDesign React Demo（${versions}）`;
  // 徽章文本先转义连字符和下划线，再编码斜杠等 URL 字符
  const message = encodeURIComponent(versions.replace(/_/g, '__').replace(/-/g, '--'));
  const badgeUrl = `https://img.shields.io/badge/TDesign%20Demo-${message}-0052D9?style=for-the-badge&logo=react&logoColor=61DAFB&labelColor=20232A`;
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

export async function parseShare(hash: string): Promise<ShareResult> {
  if (!shareHash(hash)) return {};
  if (hash.length > SHARE_PREFIX.length + 2 + MAX_PAYLOAD_BYTES * 4 / 3) return { error: INVALID_LINK };
  const match = /^#share=([12])\.([A-Za-z0-9_-]+)$/.exec(hash);
  if (!match) return { error: INVALID_LINK };
  try {
    const binary = atob(match[2].replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const json = match[1] === '2' ? await decompressJson(bytes) : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const data: unknown = JSON.parse(json);
    if (isSnapshot(data)) return { snapshot: data };
  } catch {
    // 链接截断或格式无效时，不使用不完整的分享状态初始化工作区
  }
  return { error: INVALID_LINK };
}
