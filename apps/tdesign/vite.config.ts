import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';
import { playground } from '@playground/web/vite';

import { project } from './src/config.ts';

const versionGuide = [
  '默认列表只显示当前框架的组件库。可输入包名@版本号、pkg.pr.new 链接或安装命令，导入主库、对应框架的图标包、Vue 3 或 React 的 Chat 包以及 @tdesign/*。',
  '图标默认加载稳定版。Chat 和其他扩展包需手动选中。同组点击其他版本可切换，再次点击已选版本可取消选择。',
  'Vue 3 Chat 可导入 `@tdesign-vue-next/chat@0.7.0` 或 `https://pkg.pr.new/Tencent/tdesign-vue-next/@tdesign-vue-next/chat@7179`。',
  '点击「重新运行」会刷新 PR 和 latest，固定版本与提交继续使用缓存。PR 示例还会列出目标分支和当前 PR 的提交。',
];

export default defineConfig(async () => ({
  ...await playground(new URL('./', import.meta.url), { ...project, versionGuide }),
  build: { outDir: fileURLToPath(new URL('../../dist/', import.meta.url)), emptyOutDir: true },
}));
