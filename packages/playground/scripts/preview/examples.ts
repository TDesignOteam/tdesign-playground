import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizePath } from 'vite';

import { compileExample } from '../../src/app/modules/editor/workers/compile.ts';
import { COMPOSITION_API_VERSION, RUNTIMES } from '../../src/common/framework.ts';

import type { Plugin } from 'vite';
import type { Environment } from '../../src/common/project';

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
  const metadata = JSON.parse(await readFile(manifest, 'utf8')) as { name: string; version: string };

  if (metadata.name !== name || metadata.version !== version) {
    throw new Error(`请检查 ${name}@${version} 的本地依赖`);
  }

  const path = `vendor/${name}@${version}/${file}`;
  const output = fileURLToPath(new URL(path, destination));
  await mkdir(dirname(output), { recursive: true });
  await copyFile(join(dirname(manifest), file), output);
}

/**
 * 为默认版本提供同源依赖，React 运行时已随预览入口打包
 */
export async function copyDependencies(environment: Environment, root: URL, destination: URL) {
  const project = createRequire(new URL('package.json', root));
  const { framework, packageName, version, entry } = environment;

  await Promise.all([
    vendor(destination, packageName, version, entry.script, packageName, project),
    vendor(destination, packageName, version, entry.style, packageName, project),
  ]);

  if (framework === 'react') return;

  const vue = RUNTIMES[framework];
  await vendor(destination, vue.package, vue.version, vue.file, framework === 'vue-next' ? 'vue3' : 'vue');
  if (framework === 'vue') {
    await vendor(destination, '@vue/composition-api', COMPOSITION_API_VERSION, 'dist/vue-composition-api.prod.js');
  }
}
