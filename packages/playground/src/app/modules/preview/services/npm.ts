import { getFileText } from './resource.ts';

const CARET_RANGE = /^\^(\d+)\.(\d+)\.(\d+)$/;
const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;

// 判断 CDN 解析出的版本是否满足请求的 ^ 范围
function satisfiesCaret(range: string, version: string) {
  const expected = CARET_RANGE.exec(range);
  const actual = RELEASE.exec(version);
  if (!expected || !actual) return false;

  const [major, minor, patch] = expected.slice(1).map(Number);
  const [actualMajor, actualMinor, actualPatch] = actual.slice(1).map(Number);
  // 主版本为 0 时范围限定在同一小版本
  if (actualMajor !== major || (major === 0 && actualMinor !== minor)) return false;
  return actualMinor === minor ? actualPatch >= patch : actualMinor > minor;
}

function fileKind(file: string) {
  if (file.endsWith('.css')) return 'library.css';
  if (file.endsWith('.json')) return 'package.json';
  return 'library.js';
}

export async function fetchNpmFile(packageName: string, version: string, file: string, signal?: AbortSignal, local = false) {
  const source = `${packageName}@${version}/${file}`;
  const base = local ? `${import.meta.env.BASE_URL}vendor/` : 'https://cdn.jsdelivr.net/npm/';
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(`${base}${source}`, {
    credentials: 'omit',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`加载 ${source} 失败（HTTP ${response.status}）`);

  // CDN 可能返回其它版本，固定版本必须一致，版本范围必须满足声明
  const servedVersion = response.headers.get('x-jsd-version');
  const versionMatches = servedVersion ? servedVersion === version || satisfiesCaret(version, servedVersion) : !version.startsWith('^');
  if (!versionMatches) throw new Error(`${source} 返回了 ${servedVersion ?? '未知版本'}`);
  return getFileText(response, fileKind(file), source);
}
