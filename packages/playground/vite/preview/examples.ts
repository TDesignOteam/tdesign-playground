import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizePath } from 'vite';

import { localRuntimeFiles } from '@playground/common/runtime';
import { isObject } from '@playground/common/validation';
import { compileExample } from '@playground/core/modules/editor/compiler';

import type { Plugin } from 'vite';
import type { Environment } from '@playground/common/config';

const runtime = createRequire(import.meta.url);

/**
 * 随应用打包内置示例和对应的编译产物，编辑前无需加载浏览器编译器
 */
export function examples(root: URL, environments: Environment[]) {
  const src = new URL('src/', root);
  const frameworks = new Map(environments.map(({ exampleFile, framework }) => [
    normalizePath(fileURLToPath(new URL(exampleFile, src))),
    framework,
  ]));

  return {
    name: 'playground-examples',

    async load(id: string) {
      const [file, query] = id.split('?');
      if (!query || !new URLSearchParams(query).has('playground-example')) return;

      const framework = frameworks.get(file);
      if (!framework) throw new Error('未配置示例的运行环境 ' + file);

      const source = (await readFile(file, 'utf8')).replace(/\r\n?/g, '\n');
      return 'export default ' + JSON.stringify(await compileExample(source, framework));
    },
  } satisfies Plugin;
}

async function vendor(destination: URL, name: string, version: string, file: string, alias = name, workspace = runtime) {
  const manifest = workspace.resolve(alias + '/package.json');
  const metadata: unknown = JSON.parse(await readFile(manifest, 'utf8'));

  if (!isObject(metadata) || metadata.name !== name || metadata.version !== version) {
    throw new Error(`请检查 ${name}@${version} 的本地依赖`);
  }

  const path = `vendor/${name}@${version}/${file}`;
  const output = fileURLToPath(new URL(path, destination));
  await mkdir(dirname(output), { recursive: true });
  await copyFile(join(dirname(manifest), file), output);
}

/**
 * 为默认版本提供同源依赖
 */
export async function copyDependencies(environment: Environment, root: URL, destination: URL) {
  const project = createRequire(new URL('package.json', root));
  const { framework, packageName, version, entry } = environment;
  // Vue 2 与 Vue 3 共存，按框架选择默认运行时
  const alias = (name: string) => framework === 'vue' && name === 'vue' ? 'vue26' : name;

  await Promise.all([
    vendor(destination, packageName, version, entry.script, packageName, project),
    vendor(destination, packageName, version, entry.style, packageName, project),
    ...localRuntimeFiles(framework).map(({ file, packageName: name, version: fileVersion }) => (
      vendor(destination, name, fileVersion, file, alias(name))
    )),
  ]);
}
