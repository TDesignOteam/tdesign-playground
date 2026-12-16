import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { transform } from 'esbuild';
import { compile, parseComponent } from 'vue-template-compiler/browser.js';

import { compileVue } from '../src/app/modules/editor/workers/compileVue.ts';
import { BUILTIN, COMPOSITION_API_VERSION } from '../src/common/builtin.ts';
import { libraryPackage, RUNTIMES } from '../src/common/framework.ts';

import type { Framework } from '../src/common/framework.ts';

const root = new URL('../', import.meta.url);
const destination = new URL('.generated/public/', root);

async function vendor(name: string, version: string, file: string, alias = name) {
  const metadata = JSON.parse(await readFile(new URL(`node_modules/${alias}/package.json`, root), 'utf8')) as { name: string; version: string };
  if (metadata.name !== name || metadata.version !== version) throw new Error(`请检查 ${name}@${version} 的本地依赖`);

  const path = `vendor/${name}@${version}/${file}`;
  const output = fileURLToPath(new URL(path, destination));
  await mkdir(dirname(output), { recursive: true });
  await copyFile(new URL(`node_modules/${alias}/${file}`, root), output);
  return path;
}

async function runtimes(framework: Framework) {
  const { version } = RUNTIMES[framework];

  if (framework === 'react') {
    return [
      await vendor('react', version, 'umd/react.production.min.js'),
      await vendor('react-dom', version, 'umd/react-dom.production.min.js'),
    ];
  }

  if (framework === 'vue-next') {
    return [await vendor('vue', version, 'dist/vue.global.prod.js', 'vue3')];
  }
  return [
    await vendor('vue', version, 'dist/vue.min.js'),
    await vendor('@vue/composition-api', COMPOSITION_API_VERSION, 'dist/vue-composition-api.prod.js'),
  ];
}

async function entry(framework: Framework) {
  const filename = { react: 'React.tsx', vue: 'Vue.vue', 'vue-next': 'VueNext.vue' }[framework];
  const source = await readFile(new URL(`src/assets/examples/${filename}`, root), 'utf8');
  let script = source;
  let mount = 'ReactDOM.createRoot(root).render(React.createElement(Demo))';

  if (framework === 'vue') {
    const component = parseComponent(source);
    const { render, staticRenderFns, errors } = compile(component.template!.content);
    if (errors.length) throw new Error(errors.join('\n'));
    script = component.script!.content;
    // Vue 2 模板使用 with，在构建时直接生成普通函数，避免运行时动态求值
    mount = `Demo.render = function(){${render}};
      Demo.staticRenderFns = [${staticRenderFns.map(fn => `function(){${fn}}`).join(',')}];
      new Vue({ render: h => h(Demo) }).$mount(root)`;
  }

  if (framework === 'vue-next') {
    script = compileVue(source, framework).script;
    mount = 'Vue.createApp(Demo).mount(root)';
  }

  const { code } = await transform(script, { loader: 'tsx', format: 'cjs', target: 'es2022', minify: true });

  return `(function(){
    const theme = () => document.documentElement.setAttribute('theme-mode', location.hash === '#dark' ? 'dark' : 'light');
    addEventListener('hashchange', theme);
    theme();
    const root = document.getElementById('root');
    const module = { exports: {} };
    const require = name => name === 'vue' ? Vue : { ...TDesign, version: '${BUILTIN[framework]}' };
    ${code}
    const Demo = module.exports.default;
    ${mount}
  })();`;
}

export async function buildExample(framework: Framework) {
  const name = libraryPackage(framework);
  const version = BUILTIN[framework];
  const scripts = await runtimes(framework);
  scripts.push(await vendor(name, version, 'dist/tdesign.min.js'));
  const css = await vendor(name, version, 'dist/tdesign.min.css');
  const style = await readFile(new URL('src/iframe/index.css', root), 'utf8');
  const code = (await entry(framework)).replace(/\r\n?/g, '\n').replace(/<\/script/gi, '<\\/script');
  const hash = createHash('sha256').update(code).digest('base64');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">
<title>TDesign 内置示例</title>
<link rel="stylesheet" href="${css}">
<style>${style}</style>
</head>
<body><main id="root"></main>
${scripts.map(path => `<script src="${path}"></script>`).join('\n')}
<script>${code}</script></body></html>`;

  await writeFile(new URL(`example-${framework}.html`, destination), html);
}
