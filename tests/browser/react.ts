import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { RUNTIMES } from '@playground/common/framework';

import { routeReact } from './helpers/runtime';
import { shareHash, workspace } from './helpers/workspace';

describe('react', () => {
  test('React 19 插件关闭后释放内容，保留示例的事件批处理', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{
        id: 1,
        version: '1.19.1',
      }, {
        id: 2,
        runtimeVersion: '19.0.0',
        version: '1.19.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: `import { useLayoutEffect, useRef, useState, version } from 'react';
import * as ReactDOM from 'react-dom';
import { DialogPlugin, LoadingPlugin, MessagePlugin } from 'tdesign-react';

function PluginContent({ children }) {
  useLayoutEffect(() => () => {
    const output = document.querySelector('#cleanups');
    output.textContent = String(Number(output.textContent) + 1);
  }, []);
  return <span>{children}</span>;
}

export default function Demo() {
  const [count, setCount] = useState(0);
  const loading = useRef(null);
  useLayoutEffect(() => {
    const output = document.querySelector('#commits');
    output.textContent += count + ' ';
  }, [count]);
  return <>
    <output>{version} {typeof ReactDOM.render}</output>
    <output id="commits" />
    <output id="cleanups">0</output>
    <button onClick={() => {
      const dialog = DialogPlugin.alert({ body: 'Plugin dialog', confirmBtn: 'Close dialog', onConfirm: () => dialog.destroy() });
    }}>Open dialog</button>
    <button onClick={() => MessagePlugin.success({ content: <PluginContent>Plugin message</PluginContent>, duration: 0 })}>Show message</button>
    <button onClick={() => {
      setCount(count + 1);
      MessagePlugin.closeAll();
      setCount(count + 2);
    }}>Close messages</button>
    <button onClick={() => {
      loading.current = LoadingPlugin({ attach: '#loading-target', text: <PluginContent>Plugin loading</PluginContent> });
    }}>Show loading</button>
    <button onClick={() => {
      setCount(count + 1);
      loading.current.hide();
      setCount(count + 2);
    }}>Hide loading</button>
    <div id="loading-target" style={{ position: 'relative', height: 80 }} />
  </>;
}`,
    }));

    await routeReact(page, [19]);
    await page.getByText('运行示例', { exact: true }).click();

    for (const [id, version] of [[1, RUNTIMES.react.version], [2, '19.0.0']]) {
      const preview = page.locator(`[data-preview-id="${id}"]`).frameLocator('iframe');
      await preview.getByText(version + ' undefined', { exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Open dialog' }).click();
      await preview.getByText('Plugin dialog', { exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Close dialog' }).click();
      await preview.getByText('Plugin dialog', { exact: true }).waitFor({ state: 'hidden' });

      for (const count of [1, 2]) {
        await preview.getByRole('button', { name: 'Show message' }).click();
        await preview.getByText('Plugin message', { exact: true }).waitFor();
        await preview.getByRole('button', { name: 'Close messages' }).click();
        await preview.locator('#cleanups').filter({ hasText: new RegExp('^' + count + '$') }).waitFor();
        await preview.getByText('Plugin message', { exact: true }).waitFor({ state: 'hidden' });
      }

      await preview.getByRole('button', { name: 'Show loading' }).click();
      await preview.getByText('Plugin loading', { exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Hide loading' }).click();
      await preview.locator('#cleanups').filter({ hasText: /^3$/ }).waitFor();
      const commits = preview.locator('#commits');
      await commits.filter({ hasText: /6\s*$/ }).waitFor();
      assert.equal((await commits.innerText()).trim(), '0 2 4 6');
    }
  });
});
