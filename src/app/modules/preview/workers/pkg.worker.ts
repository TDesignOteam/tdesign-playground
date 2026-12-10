import { libraryPackage } from '../../../../common/framework';

import type { Framework } from '../../../../common/framework';
import type { PreviewAssets } from '../../../../common/protocol';

export interface PkgRequest {
  framework: Framework;
  url: string;
}

export type PkgResult = { assets: PreviewAssets } | { error: string };

declare const self: DedicatedWorkerGlobalScope;

const BYTES_PER_MIB = 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 24 * BYTES_PER_MIB;
const PACKAGE_FILE_LIMITS = new Map([
  ['package/package.json', 256 * 1024],
  ['package/dist/tdesign.min.js', 8 * BYTES_PER_MIB],
  ['package/dist/tdesign.min.css', 4 * BYTES_PER_MIB],
]);
const decoder = new TextDecoder();

async function extractPackage(stream: ReadableStream<Uint8Array>, framework: Framework): Promise<PreviewAssets> {
  const reader = stream.getReader();
  const files = new Map<string, string>();
  let chunk: Uint8Array = new Uint8Array();
  let offset = 0;
  let total = 0;

  async function consumeBytes(size: number, result?: Uint8Array) {
    let copied = 0;

    while (copied < size) {
      if (offset === chunk.length) {
        const next = await reader.read();
        if (next.done) throw new Error('测试包不完整。');
        chunk = next.value;
        offset = 0;
        total += chunk.length;
        if (total > 128 * BYTES_PER_MIB) throw new Error('测试包解压后超过 128 MB。');
      }

      const count = Math.min(size - copied, chunk.length - offset);
      if (result) result.set(chunk.subarray(offset, offset + count), copied);
      copied += count;
      offset += count;
    }
  }

  function field(header: Uint8Array, start: number, end: number) {
    return decoder.decode(header.subarray(start, end)).split('\0', 1)[0];
  }

  try {
    const header = new Uint8Array(512);

    while (files.size < PACKAGE_FILE_LIMITS.size) {
      await consumeBytes(header.length, header);
      if (header.every(byte => byte === 0)) break;
      const rawSize = field(header, 124, 136).trim();
      if (!/^[0-7]+$/.test(rawSize)) throw new Error('测试包的 TAR 格式无效。');
      const size = Number.parseInt(rawSize, 8);
      if (size > 128 * BYTES_PER_MIB) throw new Error('测试包中的文件过大。');
      const name = field(header, 0, 100);
      const prefix = field(header, 345, 500);
      const path = prefix ? `${prefix}/${name}` : name;
      const limit = PACKAGE_FILE_LIMITS.get(path);
      const regularFile = header[156] === 0 || header[156] === 48;

      if (limit && regularFile) {
        if (!size || size > limit) throw new Error(`${path} 的大小超出预览限制。`);
        const contents = new Uint8Array(size);
        await consumeBytes(size, contents);
        files.set(path, decoder.decode(contents));
      } else {
        // 只保留预览所需文件，其余条目按长度跳过
        await consumeBytes(size);
      }

      // TAR 条目按 512 字节对齐
      await consumeBytes((512 - size % 512) % 512);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  function getFile(path: string) {
    const contents = files.get(path);
    if (contents === undefined) throw new Error(`缺少 ${path}，请使用含浏览器构建产物的测试包。`);
    return contents;
  }

  const metadata = JSON.parse(getFile('package/package.json')) as { name?: unknown; version?: unknown };
  const library = getFile('package/dist/tdesign.min.js');
  const css = getFile('package/dist/tdesign.min.css');
  const packageName = libraryPackage(framework);

  if (metadata.name !== packageName || typeof metadata.version !== 'string') {
    throw new Error(`请使用 ${packageName} 的有效测试包。`);
  }
  return {
    version: metadata.version,
    library,
    css,
  };
}

self.onmessage = async ({ data: { framework, url } }: MessageEvent<PkgRequest>) => {
  try {
    // 禁止重定向和凭据，避免测试包地址被替换或携带当前站点状态
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok || !response.body) throw new Error(`pkg.pr.new 返回 HTTP ${response.status}。`);
    if (Number(response.headers.get('content-length')) > MAX_DOWNLOAD_BYTES) throw new Error('测试包超过 24 MB。');
    let downloaded = 0;
    const limit = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        downloaded += chunk.length;
        if (downloaded > MAX_DOWNLOAD_BYTES) throw new Error('测试包超过 24 MB。');
        controller.enqueue(chunk);
      },
    });
    const stream = response.body.pipeThrough(limit).pipeThrough(new DecompressionStream('gzip'));
    const result: PkgResult = { assets: await extractPackage(stream, framework) };
    self.postMessage(result);
  } catch (error) {
    const result: PkgResult = { error: error instanceof Error ? error.message : String(error) };
    self.postMessage(result);
  }
};
