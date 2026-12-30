import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { confirmRecording, example, resizePreviews, runVue, shareHash, workspace } from './helpers/workspace';

import type { TestContext } from 'node:test';

async function runReactSync(t: TestContext, source: string) {
  const page = await workspace(t, shareHash({
    framework: 'react',
    panels: [1, 2].map(id => ({
      id,
      version: '1.19.1',
    })),
    primaryId: 1,
    source,
    syncEnabled: true,
    theme: 'light',
    visualDiff: false,
  }));

  await page.getByText('运行示例', { exact: true }).click();
  await page.locator('.version-preview--locked').waitFor();

  return {
    left: page.locator('iframe').first().contentFrame(),
    page,
    right: page.locator('iframe').last().contentFrame(),
  };
}

describe('sync', () => {
  test('同步与分享回放平滑移动蓝点，普通轨迹不向示例派发 mousemove', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      primaryId: 1,
      syncEnabled: true,
      theme: 'light',
      visualDiff: true,
      panels: [1, 2].map(id => ({
        id,
        version: '1.21.1',
      })),
      source: `<template><button data-sync-id="move" style="width:300px;height:100px" @mousemove="moves++" @click="clicked=true">
      {{ clicked ? '完成' : '开始' }}-{{ moves }}
    </button><output style="display:block;width:120px;height:80px">{{ moves }}</output></template>
    <script setup>import { ref } from 'vue'; const clicked=ref(false), moves=ref(0)</script>`,
    }));
    const text = (label: string) => page.getByText(label, { exact: true });
    const follower = page.locator('iframe').last().contentFrame();
    const pointer = follower.locator('.playground-replay-pointer');
    await text('运行示例').click();
    await follower.getByText('开始-0').waitFor();
    await resizePreviews(page);
    await text('开始录制').click();
    await confirmRecording(page);
    const { x, y } = (await page.locator('iframe').first().contentFrame().locator('button').boundingBox())!;
    await page.mouse.move(x + 15, y + 40);
    await page.mouse.move(x + 270, y + 40, { steps: 45 });
    await pointer.waitFor();
    const widths = await page.locator('iframe').evaluateAll(frames => frames.map(frame => frame.clientWidth));
    assert.ok(Math.abs(widths[0] - widths[1]) > 100);
    const frame = await page.locator('iframe').last().elementHandle().then(el => el.contentFrame());

    await frame!.waitForFunction(() => {
      const dot = globalThis.document.querySelector<HTMLElement>('.playground-replay-pointer')?.getBoundingClientRect();
      const button = globalThis.document.querySelector<HTMLElement>('button')!.getBoundingClientRect();
      return dot && Math.abs(dot.left + dot.width / 2 - button.left - 270) < 2;
    });
    await page.mouse.click(x + 270, y + 40);
    await follower.getByText('完成-0').waitFor();

    // 左侧计数随真实鼠标变化，右侧保持 0。文字不同也应落在相同的元素内
    const output = page.locator('iframe').first().contentFrame().locator('output');
    assert.notEqual(await output.innerText(), await follower.locator('output').innerText());
    const box = (await output.boundingBox())!;
    await page.mouse.move(box!.x + 30, box!.y + 60);
    await frame!.waitForFunction(() => {
      const dot = globalThis.document.querySelector<HTMLElement>('.playground-replay-pointer')?.getBoundingClientRect();
      const rect = globalThis.document.querySelector<HTMLElement>('output')!.getBoundingClientRect();

      return dot && Math.abs(dot.left + dot.width / 2 - rect.left - 30) < 2
        && Math.abs(dot.top + dot.height / 2 - rect.top - 60) < 2;
    });
    await text('结束录制').click();
    await text('一键复现').waitFor();
    assert.equal(await text('此示例包含操作录制').count(), 0);
    await text('分享').click();
    await text('Markdown 徽章').click();
    const link = (await page.locator('.share-dialog__badge a').getAttribute('href'))!;
    await page.goto(link);
    await text('运行并复现').click();
    await pointer.waitFor();
    const replay = await page.locator('iframe').last().elementHandle().then(el => el.contentFrame());

    await replay!.waitForFunction(() => {
      const x = globalThis.document.querySelector<HTMLElement>('.playground-replay-pointer')?.getBoundingClientRect().left;
      return x! > 80 && x! < 250;
    });
    await follower.getByText('完成-0').waitFor();
    await text('一键复现').waitFor();
    await pointer.waitFor({ state: 'detached' });
  });

  test('控件顺序变化时跟随同名按钮，目标缺失时不把相对坐标投到视口', async (t) => {
    const page = await example(t, true);
    const left = page.locator('iframe').first().contentFrame();
    const right = page.locator('iframe').last().contentFrame();
    const button = right.getByText('Plus');
    const pointer = right.locator('.playground-replay-pointer');
    await page.locator('.version-preview--locked').waitFor();
    await page.getByRole('button', {
      name: '开始录制',
      disabled: false,
    }).waitFor();
    // 模拟另一版本新增一个同类按钮
    await button.evaluate((el) => {
      const extra = el.ownerDocument.createElement('button');
      extra.textContent = '其它操作';
      el.before(extra);
    });
    await left.getByText('Plus').hover();
    await right.locator('button.playground-mirror-hover').filter({ hasText: 'Plus' }).waitFor();
    await pointer.waitFor();
    await right.locator('output').evaluate(el => el.remove());
    await left.locator('output').hover();
    await pointer.waitFor({
      state: 'detached',
      timeout: 600,
    });
    await left.getByText('Plus').hover();
    await pointer.waitFor();
  });

  test('表单输入按原值同步，分享录制后可回放密码和验证码', async (t) => {
    const { left, page, right } = await runReactSync(t, `import { useState } from 'react';
      export default () => {
        const [password, setPassword] = useState('');
        return <>
          <input placeholder="验证码" />
          <input type="password" onChange={e => setPassword(e.target.value)} />
          <output>{password.length}</output>
        </>;
      }`);

    await page.getByText('开始录制', { exact: true }).click();
    await confirmRecording(page);
    const code = '1234';
    const password = 'test-only';

    async function checkInputs(panel: typeof left) {
      await panel.getByText(String(password.length), { exact: true }).waitFor();
      assert.equal(await panel.getByPlaceholder('验证码').inputValue(), code);
      assert.equal(await panel.locator('input[type=password]').inputValue(), password);
    }

    await left.getByPlaceholder('验证码').fill(code);
    await left.locator('input[type=password]').fill(password);
    await checkInputs(right);

    await page.getByText('结束录制', { exact: true }).click();
    await page.getByText('一键复现', { exact: true }).waitFor();
    await page.getByText('分享', { exact: true }).click();
    const url = await page.locator('.t-dialog textarea').inputValue();
    await page.goto(url);
    await page.getByText('运行并复现', { exact: true }).click();
    await checkInputs(left);
  });

  test('同步和回放保留输入法的中间文本、确认按键及提交结果', async (t) => {
    const { left, page, right } = await runReactSync(t, `import { useState } from 'react';
      export default () => {
        const [stage, setStage] = useState('');
        const [key, setKey] = useState('');
        return <>
          <input
            onCompositionStart={() => setStage('start')}
            onInput={e => e.nativeEvent.isComposing && setStage('editing')}
            onKeyDown={e => e.nativeEvent.isComposing && setKey(e.code)}
            onCompositionEnd={e => setStage('commit ' + e.currentTarget.value)}
          />
          <output>{stage + ' ' + key}</output>
        </>;
      }`);
    const session = await page.context().newCDPSession(page);
    const compose = (text: string) => session.send('Input.imeSetComposition', {
      selectionEnd: text.length,
      selectionStart: text.length,
      text,
    });

    await page.getByText('开始录制', { exact: true }).click();
    await confirmRecording(page);
    await left.getByRole('textbox').click();
    await compose('ni');
    await right.getByText('editing', { exact: true }).waitFor();
    assert.equal(await right.getByRole('textbox').inputValue(), 'ni');

    // 输入法可接管回车并直接提交原文，最终值与中间文本相同
    await session.send('Input.dispatchKeyEvent', {
      code: 'Enter',
      key: 'Process',
      type: 'rawKeyDown',
      windowsVirtualKeyCode: 229,
    });
    await session.send('Input.insertText', { text: 'ni' });
    await session.send('Input.dispatchKeyEvent', {
      code: 'Enter',
      key: 'Enter',
      type: 'keyUp',
    });
    await right.getByText('commit ni Enter', { exact: true }).waitFor();

    // 不产生导航键的提交也要保留确认后的文本
    await compose('hao');
    await right.getByText('editing Enter', { exact: true }).waitFor();
    await session.send('Input.insertText', { text: '好' });
    await right.getByText('commit ni好 Enter', { exact: true }).waitFor();
    await page.getByText('结束录制', { exact: true }).click();
    await page.getByText('一键复现', { exact: true }).click();
    await page.getByText('停止复现', { exact: true }).waitFor();
    await page.getByText('一键复现', { exact: true }).waitFor();
    for (const panel of [left, right]) {
      await panel.getByText('commit ni好 Enter', { exact: true }).waitFor();
      assert.equal(await panel.getByRole('textbox').inputValue(), 'ni好');
    }
  });

  test('回放点击时在异步布局更新前执行帧回调，各面板独立显示尺寸观察警告', async (t) => {
    const { left, page } = await runReactSync(t, `function resize({ currentTarget: button }) {
        const expand = () => { button.style.width = '100%' };
        const observer = new ResizeObserver(expand);
        requestAnimationFrame(() => observer.observe(button));
        setTimeout(expand, 0);
      }
      export default () => <button onClick={resize}>Resize</button>`);

    // 若定时任务抢先完成布局，观察回调就不会再次改变尺寸
    await left.getByRole('button').click();
    const primary = page.locator('[data-preview-id="1"]');
    const follower = page.locator('[data-preview-id="2"]');
    await primary.getByText(/ResizeObserver/).waitFor();
    await follower.getByText(/ResizeObserver/).waitFor();
    await primary.locator('.t-alert__close').click();
    await primary.getByText(/ResizeObserver/).waitFor({ state: 'hidden' });
    assert.ok(await follower.getByText(/ResizeObserver/).isVisible());
  });

  test('多选框与嵌套容器共享文本时，面板布局不同仍能同步移除选中项', async (t) => {
    const { left, right } = await runReactSync(t, `import { useState } from 'react';
      import { Select } from 'tdesign-react';
      export default () => {
        const [value, setValue] = useState([]);
        return <>
          <Select filterable multiple options={[{ label: 'A', value: 'a' }]} value={value} onChange={setValue} />
          <output>{value.length}</output>
        </>;
      }`);

    await left.locator('input').click();
    await left.getByText('A', { exact: true }).click();
    await right.getByText('1', { exact: true }).waitFor();

    // 跟随面板增加同类容器后，从根节点出发的路径不再匹配
    await right.locator('output').evaluate(el => el.before(el.ownerDocument.createElement('div')));
    await left.locator('.t-tag__icon-close').click();
    await left.getByText('0', { exact: true }).waitFor();
    await right.getByText('0', { exact: true }).waitFor();
  });

  test('多个独立的多选框展示相同选中项时，暂停同步以免误删', async (t) => {
    const { left, page, right } = await runReactSync(t, `import { Select } from 'tdesign-react';
      export default () => [1, 2].map(id =>
        <Select defaultValue={['a']} key={id} multiple options={[{ label: 'A', value: 'a' }]} />
      )`);

    const selected = right.getByText('A', { exact: true });
    await selected.nth(1).waitFor();
    await left.locator('.t-tag__icon-close').first().click();
    await page.getByText('操作同步失败', { exact: true }).waitFor();
    assert.equal(await selected.count(), 2);
  });

  test('树选择器按各面板的实际悬停位置显示选中项提示', async (t) => {
    const { left, page, right } = await runReactSync(t, `import { TreeSelect, Tooltip } from 'tdesign-react';
      export default () => <TreeSelect filterable data={[{value:'a',label:'A'}]} defaultValue="a"
        valueDisplay={() => <Tooltip content="选中项提示"><button>选中项</button></Tooltip>} />`);

    const selected = left.getByText('选中项', { exact: true });

    // 模拟两个版本中选中项对鼠标事件的不同处理
    await selected.evaluate((button: HTMLElement) => {
      button.style.pointerEvents = 'none';
    });
    await right.getByText('选中项', { exact: true }).evaluate((button) => {
      button.style.pointerEvents = 'auto';
    });
    const field = left.locator('input').first();
    const box = (await selected.boundingBox())!;
    const input = (await field.boundingBox())!;
    const moveToInput = () => page.mouse.move(input!.x + input!.width - 10, input!.y + input!.height / 2);
    await moveToInput();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    const tip = right.getByText('选中项提示', { exact: true });
    await tip.waitFor();
    assert.equal(await left.getByText('选中项提示', { exact: true }).isVisible(), false);
    await moveToInput();
    await tip.waitFor({ state: 'hidden' });
  });

  test('删除第三面板不取消第二面板等待中的点击', async (t) => {
    const page = await runVue(t, `<template>
      <button @click="show">Start</button>
      <button v-if="open" @click="n++">Add</button>
      <p>Count {{n}}</p>
    </template>
    <script setup>
    import {ref} from 'vue'
    const n = ref(0), open = ref(false)
    function show() {
      if (innerWidth > 460) open.value = true
      else window.release = () => { open.value = true }
    }
    </script>`, {
      panels: [1, 2, 3].map(id => ({
        id,
        version: '1.21.1',
      })),
      syncEnabled: true,
    });

    await page.getByText('暂无差异', { exact: true }).waitFor();
    await resizePreviews(page);
    await page.getByRole('button', { name: '统一宽度' }).waitFor();
    await page.getByText('暂无差异', { exact: true }).waitFor();
    const first = page.locator('iframe').first().contentFrame();
    await first.getByText('Start').click();
    const second = await page.locator('[data-preview-id="2"] iframe').elementHandle().then(handle => handle.contentFrame());
    await second!.waitForFunction(() => typeof globalThis.release === 'function');
    await first.getByText('Add').click();
    await first.getByText('Count 1').waitFor();
    await page.getByTitle('更多面板操作').last().click();
    await page.getByText('删除面板', { exact: true }).click();
    await page.locator('[data-preview-id="3"]').waitFor({ state: 'detached' });
    await second!.evaluate(() => globalThis.release());
    await second!.getByText('Count 1').waitFor();
    await first.getByText('Add').click();
    await second!.getByText('Count 2').waitFor();
  });
});
