import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compileExample } from '@playground/main/modules/editor/compiler';

describe('compiler', () => {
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
