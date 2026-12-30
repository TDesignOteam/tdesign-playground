import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compileExample } from '@playground/main/modules/editor/compiler';

describe('compiler', () => {
  test('TSX 和 Vue 单文件组件只加载运行时依赖，忽略类型、注释与字符串中的引用', async () => {
    const script = `
      import type { Item } from 'types-only';
      import { item as value } from 'widgets/data';
      // require('comment')
      const text: Item = value ?? "require('literal')";
    `;
    const react = await compileExample(script + 'export default () => <span>{text}</span>', 'react');
    assert.deepEqual(react.dependencies.sort(), ['react/jsx-runtime', 'widgets/data']);

    const source = `<script lang="ts">${script} export default { data: () => ({ text }) }</script>
      <template><span>{{ text }}</span></template>`;
    const vue = await compileExample(source, 'vue');
    assert.deepEqual(vue.dependencies, ['widgets/data']);
    assert.deepEqual(vue.vue27?.dependencies, ['widgets/data']);
    const next = await compileExample(source, 'vue-next');
    assert.deepEqual(next.dependencies.sort(), ['vue', 'widgets/data']);
  });

  test('默认、命名和命名空间导入共用依赖，异步导入保留子路径', async () => {
    const script = `
      import base, { label as title } from 'widgets';
      import * as widgets from 'widgets';
      const load = () => import('widgets/detail');
      const text = [base, title, widgets.value, load].join('');
    `;
    const dependencies = ['widgets', 'widgets/detail'];
    const react = await compileExample(script + 'export default function Demo() { return <span>{text}</span> }', 'react');
    assert.deepEqual(react.dependencies.sort(), ['react/jsx-runtime', ...dependencies]);

    const template = '<template><span>{{ text }}</span></template>';
    const options = await compileExample(`<script>${script} export default { data: () => ({ text }) }</script>${template}`, 'vue');
    assert.deepEqual(options.dependencies.sort(), dependencies);
    const setup = `<script setup>${script}</script>${template}`;
    const vue = await compileExample(setup, 'vue');
    assert.deepEqual(vue.vue27?.dependencies.sort(), dependencies);
    const next = await compileExample(setup, 'vue-next');
    assert.deepEqual(next.dependencies.sort(), ['vue', ...dependencies]);
  });

  test('普通 Vue 脚本同时生成两个运行时的产物，script setup 仅支持 Vue 2.7', async () => {
    const common = await compileExample('<template><button>{{count}}</button></template><script>export default {data:()=>({count:0})}</script>', 'vue');
    assert.equal(common.vue26Error, undefined);
    assert.equal(common.vue27Error, undefined);
    assert.ok(common.javascript);
    assert.ok(common.vue27?.javascript);

    const setup = await compileExample('<template><span>{{count}}</span></template><script setup lang="ts">import {ref} from "vue"; const count=ref<number>(0)</script>', 'vue');
    assert.ok(setup.vue26Error);
    assert.equal(setup.vue27Error, undefined);
    assert.deepEqual(setup.vue27?.dependencies, ['vue']);
  });

  test('Vue 2.7 拒绝运行时缺少支持的脚本宏和异步初始化', async () => {
    for (const source of ['<script setup>await Promise.resolve()</script>', '<script setup>const model=defineModel()</script>']) {
      await assert.rejects(compileExample(source, 'vue'), /Vue 2.7 不支持/);
    }
  });
});
