import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { transform } from 'esbuild';

import { compileVue } from '../src/app/modules/editor/workers/compileVue.ts';
import { COMPOSITION_API_VERSION, RUNTIMES } from '../src/common/framework.ts';

import type { Framework } from '../src/common/framework.ts';
import type { Environment } from '../src/common/project';

const runtime = createRequire(import.meta.url);

async function vendor(destination: URL, name: string, version: string, file: string, alias = name, workspace = runtime) {
  const manifest = workspace.resolve(alias + '/package.json');
  const metadata = JSON.parse(await readFile(manifest, 'utf8')) as { name: string; version: string };
  if (metadata.name !== name || metadata.version !== version) throw new Error(`请检查 ${name}@${version} 的本地依赖`);

  const path = `vendor/${name}@${version}/${file}`;
  const output = fileURLToPath(new URL(path, destination));
  await mkdir(dirname(output), { recursive: true });
  await copyFile(join(dirname(manifest), file), output);
  return path;
}

async function runtimes(framework: Framework, destination: URL) {
  const { version } = RUNTIMES[framework];

  if (framework === 'react') {
    return [
      await vendor(destination, 'react', version, 'umd/react.production.min.js'),
      await vendor(destination, 'react-dom', version, 'umd/react-dom.production.min.js'),
    ];
  }

  if (framework === 'vue-next') {
    return [await vendor(destination, 'vue', version, RUNTIMES[framework].file, 'vue3')];
  }
  return [
    await vendor(destination, 'vue', version, RUNTIMES[framework].file),
    await vendor(destination, '@vue/composition-api', COMPOSITION_API_VERSION, 'dist/vue-composition-api.prod.js'),
  ];
}

async function entry(environment: Environment, root: URL) {
  const { framework, exampleFile } = environment;
  const source = await readFile(new URL(exampleFile, new URL('src/', root)), 'utf8');
  let script = source;
  let mount = 'ReactDOM.createRoot(root).render(React.createElement(Demo))';

  let render = '';

  if (framework !== 'react') {
    const compiled = compileVue(source, framework);
    script = compiled.script;
    render = compiled.render;
    mount = framework === 'vue'
      ? 'new Vue({ render: h => h(Demo) }).$mount(root)'
      : 'Vue.createApp(Demo).mount(root)';
  }

  const { code } = await transform(script, { loader: 'tsx', format: 'cjs', target: 'es2022', minify: true });

  return `(function(){
    const theme = () => document.documentElement.setAttribute('theme-mode', location.hash === '#dark' ? 'dark' : 'light');
    addEventListener('hashchange', theme);
    theme();
    const root = document.getElementById('root');
    const module = { exports: {} };
    const require = name => name === 'vue' ? Vue : { ...window[${JSON.stringify(environment.entry.global)}], version: ${JSON.stringify(environment.version)} };
    (function(){
      ${code}
    })();
    ${render}
    const Demo = module.exports.default;
    ${mount}
  })();`;
}

export async function buildExample(environment: Environment, projectName: string, root: URL, destination: URL) {
  const project = createRequire(new URL('package.json', root));
  const { framework, packageName: name, version, entry: libraryEntry } = environment;
  const scripts = await runtimes(framework, destination);
  scripts.push(await vendor(destination, name, version, libraryEntry.script, name, project));
  const css = await vendor(destination, name, version, libraryEntry.style, name, project);
  const style = await readFile(new URL('../src/iframe/index.css', import.meta.url), 'utf8');
  const code = (await entry(environment, root)).replace(/\r\n?/g, '\n').replace(/<\/script/gi, '<\\/script');
  const hash = createHash('sha256').update(code).digest('base64');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">
<title>${projectName} 内置示例</title>
<link rel="stylesheet" href="${css}">
<style>${style}</style>
</head>
<body><main id="root"></main>
${scripts.map(path => `<script src="${path}"></script>`).join('\n')}
<script>${code}</script></body></html>`;

  await writeFile(new URL(`example-${framework}.html`, destination), html);
}
