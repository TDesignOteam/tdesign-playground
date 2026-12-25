const FILE_LIMITS = {
  'catalog.json': 8 * 1024 * 1024,
  'entry.mjs': 256 * 1024,
  'extension.bundle.mjs': 10 * 1024 * 1024,
  'extension.css': 2 * 1024 * 1024,
  'library.css': 4 * 1024 * 1024,
  'library.js': 8 * 1024 * 1024,
  'package.json': 256 * 1024,
};

export async function getFileText(response: Response, file: keyof typeof FILE_LIMITS, source: string = file) {
  if (!response.ok) throw new Error(`加载 ${source} 失败（HTTP ${response.status}）。`);
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  let expected = ['application/javascript', 'text/javascript'];
  if (file.endsWith('.css')) expected = ['text/css'];
  if (file.endsWith('.json')) {
    expected = ['application/json', 'application/vnd.npm.install-v1+json'];
  }

  if (!mime || !expected.includes(mime)) throw new Error(`${source} 返回的文件类型不正确`);
  if (!response.body) throw new Error(`${source} 内容为空。`);

  // CDN 可能压缩响应，按浏览器解压后的实际字节数限制文件大小
  let size = 0;
  const limit = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      size += chunk.length;
      if (size > FILE_LIMITS[file]) throw new Error(`${source} 的大小超出预览限制。`);
      controller.enqueue(chunk);
    },
  });
  const text = await new Response(response.body.pipeThrough(limit)).text();
  if (!text) throw new Error(`${source} 内容为空。`);
  return text;
}
