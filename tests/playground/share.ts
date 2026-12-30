import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';

import { project } from '@apps/tdesign';
import { panelPullRequests } from '@playground/core/modules/preview/utils';
import { createShareContent, createShareUrl, parseShare, pinnedVersionMessage, ShareSizeError } from '@playground/core/modules/share';
import { pinPanel, resolvedPanels } from '@playground/core/store/record';

import { createEnvironment } from '../helpers/environment';

import type { Framework } from '@playground/common/framework';
import type { SyncAction, SyncTarget } from '@playground/common/protocol';
import type { Recording } from '@playground/common/record';
import type { ShareResult, ShareSnapshot } from '@playground/core/modules/share';

const environments = (['react', 'vue', 'vue-next'] as const).map(framework => createEnvironment({ framework }));

function createSnapshot(framework: Framework = 'react'): ShareSnapshot {
  return {
    framework,
    source: 'example',
    panels: [{
      id: 1,
      version: '1.0.0',
    }],
    primaryId: 1,
    syncEnabled: false,
    visualDiff: true,
    theme: 'light',
  };
}

function encodeShare(snapshot: unknown) {
  return '#share=2.' + gzipSync(JSON.stringify(snapshot)).toString('base64url');
}

function expectSuccess(result: ShareResult) {
  assert.ok('snapshot' in result, 'error' in result ? result.error : undefined);
  return result;
}

function expectFailure(result: ShareResult) {
  assert.ok('error' in result);
  return result;
}

describe('share', () => {
  test('旧双面板分享补全框架后保留源码、面板顺序、主面板和固定版本', async () => {
    // 固定旧版 v2 的 gzip 字节，避免当前编码器与解码器一起改变时掩盖兼容性问题。
    const hash = '#share=2.H4sIAAAAAAAC_02PQQrCMBBFr1JGcFWSigshFnGhC88gLsZmosEkDUmqiHgXNx7D2-g9jBbE5bz__4O5QGy70BAIqBNZbzDRrI4e3ez5uL3uj2KI1k-LwajmX1rzXw1KyIRMBLG-gJYgxiUcKUTduuwbsYpVcC37aPIf7VPyUXDuDzvmA3N04pJsO8dtI0nl0Sarg7YYzqt-G8-uWTrcGsp3Ch1lnY4dmoVWCoRCEzNKe7KfVySGA1zfKkJ-FNwAAAA';
    const expected = {
      framework: 'vue-next',
      source: '<template><span>你好 &amp; #1</span></template>',
      panels: [
        {
          id: 3,
          version: '1.0.0',
        },
        {
          id: 7,
          version: 'https://pkg.pr.new/demo@abcdef0',
        },
      ],
      primaryId: 7,
      syncEnabled: true,
      visualDiff: false,
      theme: 'dark',
    };
    const result = expectSuccess(await parseShare(hash, environments, 'vue-next'));
    assert.deepEqual(result.snapshot, expected);
    const url = await createShareUrl(result.snapshot, result.environment, 'https://example.org/?framework=vue-next');
    assert.deepEqual(expectSuccess(await parseShare(new URL(url).hash, environments)).snapshot, expected);
  });

  test('分享按内容选择框架，编码保留快照并清除查询参数', async () => {
    for (const environment of environments) {
      const snapshot = createSnapshot(environment.framework);
      const result = await parseShare(encodeShare(snapshot), environments);
      assert.equal(expectSuccess(result).environment, environment);
      assert.deepEqual(expectSuccess(result).snapshot, snapshot);
      const url = new URL(await createShareUrl(snapshot, environment, 'https://example.org/demo/?framework=vue&pr=3#old'));
      assert.equal(url.pathname, '/demo/');
      assert.equal(url.search, '');
      assert.match(url.hash, /^#share=2\./);
      assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(url.hash.slice('#share=2.'.length), 'base64url')).toString()), snapshot);
    }
  });

  test('拒绝损坏、超限及无效框架的快照，录制失效时仍可手动运行', async () => {
    const snapshot = createSnapshot();
    const environment = environments.find(env => env.framework === snapshot.framework);
    assert.ok(environment);
    const read = (patch: Record<string, unknown>) => parseShare(encodeShare({
      ...snapshot,
      ...patch,
    }), environments);
    const uncompressed = '#share=1.' + Buffer.from(JSON.stringify(snapshot)).toString('base64url');
    assert.ok(!('snapshot' in await parseShare(uncompressed, environments)));
    assert.match(expectFailure((await parseShare(uncompressed, environments))).error, /不支持/);
    for (const hash of ['#share=1.abc', '#share=2.abc', '#share=2.' + 'a'.repeat(65537)]) {
      assert.ok(expectFailure((await parseShare(hash, environments))).error);
    }

    for (const patch of [{ framework: null }, { framework: '' }, { framework: 'unknown' }, { source: 'a'.repeat(262145) }, { panels: [{
      id: 1,
      version: 'next',
    }] }]) {
      assert.ok(expectFailure((await read(patch))).error);
    }

    const invalid = await read({ recording: { steps: [] } });
    assert.ok(expectSuccess(invalid).warning);
    assert.deepEqual(expectSuccess(invalid).snapshot, snapshot);
    const latest = await read({ panels: [{
      id: 1,
      version: 'latest',
    }] });

    assert.equal(expectSuccess(latest).snapshot.panels[0].version, 'latest');
    await assert.rejects(createShareUrl(expectSuccess(latest).snapshot, environment, 'https://example.org/'), /解析/);
    const pinnedRuntime = await read({ panels: [{
      id: 1,
      version: '1.0.0',
      runtimeVersion: '17.0.2',
    }] });

    assert.equal(expectSuccess(pinnedRuntime).snapshot.panels[0].runtimeVersion, '17.0.2');
    for (const runtimeVersion of ['latest', '17', 'https://pkg.pr.new/tdesign-react@123']) {
      assert.ok(expectFailure(await read({ panels: [{
        id: 1,
        version: '1.0.0',
        runtimeVersion,
      }] })).error);
    }
  });

  test('分享读写遵循环境的运行时支持范围', async () => {
    const environment = createEnvironment({
      framework: 'vue',
      minRuntime: '2.6.10',
      maxRuntime: '2.7.0',
    });
    const snapshot = createSnapshot('vue');

    for (const runtimeVersion of ['2.6.10', '2.6.14']) {
      const value = {
        ...snapshot,
        panels: [{
          id: 1,
          version: '1.0.0',
          runtimeVersion,
        }],
      };
      const url = new URL(await createShareUrl(value, environment, 'https://example.org/'));
      assert.deepEqual(expectSuccess(await parseShare(url.hash, [environment])).snapshot, value);
    }

    for (const runtimeVersion of ['2.6.9', '2.7.0', '2.7.16', '3.2.0']) {
      const value = {
        ...snapshot,
        panels: [{
          id: 1,
          version: '1.0.0',
          runtimeVersion,
        }],
      };

      assert.ok(expectFailure(await parseShare(encodeShare(value), [environment])).error);
      await assert.rejects(createShareUrl(value, environment, 'https://example.org/'), /面板配置无效/);
    }
  });

  test('分享保留 Vue 发布分支和运行时配对，拒绝不兼容的组合', async () => {
    const environment = project.environments.find(env => env.framework === 'vue')!;
    const snapshot = {
      ...createSnapshot('vue'),
      panels: [{
        id: 1,
        version: '1.17.1-naruto',
        runtimeVersion: '2.7.16',
      }],
    };
    const url = new URL(await createShareUrl(snapshot, environment, 'https://example.org/'));
    assert.deepEqual(expectSuccess(await parseShare(url.hash, [environment])).snapshot, snapshot);
    for (const panel of [{
      id: 1,
      version: '1.17.1-naruto',
    }, {
      id: 1,
      version: '1.17.1',
      runtimeVersion: '2.7.16',
    }]) {
      const invalid = {
        ...snapshot,
        panels: [panel],
      };

      assert.ok(expectFailure(await parseShare(encodeShare(invalid), [environment])).error);
      await assert.rejects(createShareUrl(invalid, environment, 'https://example.org/'), /面板配置无效/);
    }
  });

  test('分享配置限制面板数量', async () => {
    const snapshot = createSnapshot();
    const panels = [1, 2, 3, 4].map(id => ({
      id,
      version: '1.0.0',
    }));
    const environment = environments[0];
    const atLimit = {
      ...snapshot,
      panels: panels.slice(0, 3),
    };

    assert.equal(expectSuccess(await parseShare(encodeShare(atLimit), environments)).snapshot.panels.length, 3);
    assert.ok(expectFailure(await parseShare(encodeShare({
      ...snapshot,
      panels,
    }), environments)).error);
    await assert.rejects(createShareUrl({
      ...snapshot,
      panels,
    }, environment, 'https://example.org/'), /最多/);
  });

  test('旧分享按应用配置识别主包、子路径和扩展，拒绝歧义与名称前缀误匹配', async () => {
    const custom = [
      createEnvironment({
        framework: 'vue',
        packageName: 'widgets',
      }),
      createEnvironment({
        framework: 'vue-next',
        packageName: '@example/widgets',
        importScope: '@extras',
      }),
    ];
    const read = (...names: string[]) => parseShare(encodeShare({
      ...createSnapshot(),
      framework: undefined,
      source: '<script>' + names.map(name => `import '${name}';`).join('') + '</script>',
    }), custom);

    assert.equal(expectSuccess(await read('widgets/button')).snapshot.framework, 'vue');
    assert.equal(expectSuccess(await read('@example/widgets')).snapshot.framework, 'vue-next');
    assert.equal(expectSuccess(await read('@extras/chat')).snapshot.framework, 'vue-next');
    assert.ok(expectFailure(await read('widgets-other')).error);
    assert.ok(expectFailure(await read('tdesign-vue')).error);
    assert.ok(expectFailure(await read('widgets', '@example/widgets')).error);
  });

  test('旧分享缺少框架时识别源码，参数优先且新分享补全框架', async () => {
    const environments = project.environments.map(({ framework, importScope, packageName }) => createEnvironment({
      framework,
      importScope,
      packageName,
    }));
    const snapshot = createSnapshot();
    const { framework: omittedFramework, ...legacy } = snapshot;
    assert.equal(omittedFramework, snapshot.framework);
    const cases = [
      ['react', 'import React from \'react\'; export default () => <div>old</div>'],
      ['react', 'export default () => <div>old</div>'],
      ['vue-next', '<script setup>import {Button} from \'tdesign-vue-next\'</script><template><Button /></template>'],
      ['vue-next', '<script>import {Button} from \'tdesign-vue-next\';export default {}</script>'],
      ['vue', '<script setup>import {Button} from \'tdesign-vue\'</script><template><Button /></template>'],
      ['vue', '<script>import {Button} from \'tdesign-vue\';export default {}</script>'],
      ['react', '// import {Button} from \'tdesign-vue\';\nexport default () => <div/>'],
    ];

    for (const [framework, source] of cases) {
      const result = await parseShare(encodeShare({
        ...legacy,
        source,
      }), environments);

      assert.equal(expectSuccess(result).environment?.framework, framework);
      assert.equal(expectSuccess(result).snapshot.source, source);
      const url = await createShareUrl(expectSuccess(result).snapshot, expectSuccess(result).environment, 'https://example.org/');
      assert.equal(expectSuccess((await parseShare(new URL(url).hash, environments))).snapshot.framework, framework);
    }

    const ambiguous = encodeShare({
      ...legacy,
      source: '<template>shared</template>',
    });

    assert.ok(expectFailure((await parseShare(ambiguous, environments))).error);
    assert.equal(expectSuccess((await parseShare(ambiguous, environments, 'vue'))).snapshot.framework, 'vue');
    assert.ok(!('snapshot' in await parseShare(encodeShare(legacy), environments, 'unknown')));
    assert.equal(expectSuccess((await parseShare(encodeShare(snapshot), environments, 'vue'))).snapshot.framework, 'react');
  });

  test('分享徽章沿用部署目录，切换面板配置只改变目标链接', async () => {
    const env = createEnvironment({
      framework: 'react',
      packageName: 'demo',
      repository: 'example/demo',
    });
    const page = 'https://example.org/tools/demo/?framework=vue#share=old';
    const snapshot: ShareSnapshot = {
      panels: [],
      framework: env.framework,
      source: 'demo',
      theme: 'light',
      visualDiff: true,
      syncEnabled: false,
      primaryId: 1,
    };
    const panels = [{
      id: 1,
      version: '1.0.0',
    }, {
      id: 2,
      version: '2.0.0',
    }];

    for (const selection of [panels.slice(0, 1), panels]) {
      const data = {
        ...snapshot,
        panels: selection,
      };
      const content = await createShareContent(data, env, page, 'Example [UI]');
      assert.equal(content.badgeUrl, 'https://example.org/tools/demo/badge.svg');
      assert.equal(content.label, 'Open in Example [UI] Playground');
      assert.equal(content.markdown, '[![Open in Example \\[UI\\] Playground](' + content.badgeUrl + ')](' + content.url + ')');
      assert.deepEqual(expectSuccess((await parseShare(new URL(content.url).hash, [env]))).snapshot, data);
    }
  });

  test('分享区分体积超限和配置错误，链接还原录制步骤与目标', async () => {
    const env = createEnvironment({
      icons: {
        name: 'tdesign-icons-vue-next',
        file: 'index.js',
      },
      framework: 'vue-next',
      repository: 'Tencent/tdesign-vue-next',
      packageName: 'tdesign-vue-next',
    });
    const target: SyncTarget = {
      scope: 'demo',
      path: [{
        tag: 'select',
        index: 0,
        count: 1,
      }],
    };
    const steps: Recording['steps'] = (['input', 'change'] as const).map(type => ({
      action: {
        type,
        target,
        value: ['80'],
      },
      delay: 50,
    }));
    const snapshot: ShareSnapshot = {
      framework: env.framework,
      panels: [{
        id: 3,
        version: 'https://pkg.pr.new/tdesign-vue-next@abcdef1',
        iconVersion: '0.4.12',
      }],
      source: 'test',
      theme: 'light',
      visualDiff: true,
      syncEnabled: false,
      primaryId: 3,
      recording: {
        enabled: false,
        primaryId: 3,
        steps,
      },
    };
    const share = (patch: Partial<ShareSnapshot>) => createShareUrl({
      ...snapshot,
      ...patch,
    }, env, 'https://example.org/');
    const url = new URL(await share({}));
    assert.equal(url.search, '');
    assert.deepEqual(expectSuccess((await parseShare(url.hash, [env]))).snapshot, snapshot);
    await assert.rejects(share({ source: 'a'.repeat(256 * 1024) }), ShareSizeError);
    await assert.rejects(share({ panels: [{
      ...snapshot.panels[0],
      iconVersion: 'latest',
    }] }), /面板配置无效/);
    await assert.rejects(share({ primaryId: 4 }), error => !(error instanceof ShareSizeError));
  });

  test('双提交链接保留关联信息与同步回放，未固定的 PR 版本只能手动运行', async () => {
    const env = createEnvironment({
      framework: 'vue',
      repository: 'Tencent/tdesign-vue',
      packageName: 'tdesign-vue',
    });
    const review = {
      repo: env.repository,
      number: 3983,
      title: 'Slider',
      base: 'develop',
      baseSha: 'a'.repeat(40),
      headSha: 'b'.repeat(40),
    };
    const panels = [review.baseSha, review.headSha].map((sha, index) => ({
      id: index + 1,
      version: 'https://pkg.pr.new/Tencent/tdesign-vue/tdesign-vue@' + sha,
    }));
    const anchor = {
      by: 'text' as const,
      value: '运行本例',
      tag: 'button',
      count: 1,
      index: 0,
    };
    const action: SyncAction = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.5,
      target: {
        scope: 'demo',
        path: [],
        anchor,
      },
    };
    const snapshot: ShareSnapshot = {
      framework: 'vue',
      panels,
      review,
      source: '<template><button>运行本例</button></template>',
      primaryId: 1,
      syncEnabled: false,
      visualDiff: true,
      theme: 'light',
      recording: {
        enabled: true,
        primaryId: 1,
        steps: [{
          delay: 0,
          action,
        }],
      },
    };
    const read = () => parseShare('#share=2.' + gzipSync(JSON.stringify(snapshot)).toString('base64url'), [env]);
    assert.deepEqual(expectSuccess((await read())).snapshot, snapshot);
    const url = new URL(await createShareUrl(snapshot, env, 'https://example.org/?pr=123'));
    assert.equal(url.search, '');
    assert.deepEqual(expectSuccess((await parseShare(url.hash, [env]))).snapshot, snapshot);
    panels[1].version = 'https://pkg.pr.new/tdesign-vue@3983';
    const result = await read();
    assert.ok(expectSuccess(result).warning);
    assert.equal(expectSuccess(result).snapshot.recording, undefined);
    assert.equal(expectSuccess(result).snapshot.review!.number, 3983);
    await assert.rejects(createShareUrl(snapshot, env, url.href), /固定/);
  });

  test('固定 PR 构建时保留编号，重新分享和附带录制仍可溯源', async () => {
    const env = createEnvironment({
      framework: 'react',
      repository: 'Tencent/tdesign-react',
      packageName: 'tdesign-react',
    });
    const snapshot = createSnapshot(env.framework);
    const source = 'https://pkg.pr.new/tdesign-react@';
    const panel = {
      id: snapshot.primaryId,
      version: source + '123456',
    };
    const loaded = pinPanel(panel, 'abcdef1');

    assert.deepEqual(loaded, {
      id: panel.id,
      version: source + 'abcdef1',
      prNumber: 123456,
      extensions: undefined,
    });

    const panels = resolvedPanels([panel], { [panel.id]: loaded }, [panel.id], env);
    const action: SyncAction = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.5,
      target: 'background',
    };
    const recording: Recording = {
      enabled: false,
      primaryId: panel.id,
      steps: [{
        delay: 0,
        action,
      }],
    };
    const url = 'https://example.org/';

    for (const data of [{
      ...snapshot,
      panels,
    }, {
      ...snapshot,
      panels: [loaded],
      recording,
    }] satisfies ShareSnapshot[]) {
      const share = await createShareUrl(data, env, url);
      const reopened = expectSuccess((await parseShare(new URL(share).hash, [env]))).snapshot;
      assert.equal(reopened.panels[0].prNumber, 123456);
      assert.equal(reopened.panels[0].version, source + 'abcdef1');
      assert.deepEqual(reopened.recording, ('recording' in data ? data.recording : undefined));
      assert.equal(await createShareUrl(reopened, env, url), share);
    }

    const invalid = {
      ...snapshot,
      panels: [{
        ...panel,
        prNumber: 123456,
      }],
    };

    await assert.rejects(createShareUrl(invalid, env, url), /面板配置无效/);
  });

  test('固定扩展包版本后仍能从分享链接识别 PR，普通提交不推断编号', async () => {
    const env = createEnvironment({ extension: () => ({
      repo: 'org/icons',
      title: 'Icons',
    }) });
    const source = 'https://pkg.pr.new/org/icons/icons@12';
    const commit = 'https://pkg.pr.new/org/icons/icons@1234567';
    const snapshot = createSnapshot();
    const panel = {
      ...snapshot.panels[0],
      extensions: [source],
    };
    const loaded = pinPanel(panel, undefined, new Map([[source, commit]]));
    const panels = resolvedPanels([panel], { [panel.id]: loaded }, [panel.id], env);
    const url = await createShareUrl({
      ...snapshot,
      panels,
    }, env, 'https://example.org');
    const reopened = expectSuccess(await parseShare(new URL(url).hash, [env])).snapshot;
    assert.deepEqual(reopened.panels[0].extensions, [commit]);
    assert.deepEqual(panelPullRequests(reopened.panels, env), [{
      number: 12,
      repo: 'org/icons',
    }]);
    assert.deepEqual(panelPullRequests([{
      ...panel,
      extensions: [commit],
    }], env), []);
  });

  test('只校验录制目标依赖，动态扩展不能进入回放，固定版本与提交可读写', async () => {
    const env = createEnvironment({
      framework: 'vue-next',

      extension: name => name === '@tdesign-vue-next/chat'
        ? {
            title: 'Chat',
            repo: 'Tencent/tdesign-vue-next',
          }
        : undefined,
    });
    const name = '@tdesign-vue-next/chat';
    const pkg = 'https://pkg.pr.new/Tencent/tdesign-vue-next/' + name;
    const snapshot = createSnapshot(env.framework);
    const action: SyncAction = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.5,
      target: 'background',
    };
    const recording: Recording = {
      enabled: true,
      primaryId: 1,
      steps: [{
        delay: 0,
        action,
      }],
    };
    const read = (data: ShareSnapshot) => parseShare('#share=2.' + gzipSync(JSON.stringify(data)).toString('base64url'), [env]);
    const write = (data: ShareSnapshot) => createShareUrl(data, env, 'https://example.org/');
    const dynamic = [name, name + '@latest', pkg + '@7179'];

    for (const extension of [...dynamic, name + '@0.7.0', pkg + '@abcdef1']) {
      const panels = [...snapshot.panels, {
        id: 2,
        version: '1.21.1',
        extensions: [extension],
      }];
      const sync = {
        ...snapshot,
        panels,
        recording,
      };

      if (dynamic.includes(extension)) {
        const result = await read(sync);
        assert.ok(expectSuccess(result).warning);
        assert.equal(expectSuccess(result).snapshot.recording, undefined);
        await assert.rejects(write(sync), /固定/);
      } else {
        assert.deepEqual(expectSuccess((await read(sync))).snapshot, sync);
        await write(sync);
      }

      const independent = {
        ...sync,
        recording: {
          ...recording,
          enabled: false,
        },
      };

      assert.deepEqual(expectSuccess((await read(independent))).snapshot, independent);
      await write(independent);
      const multi: ShareSnapshot & { recording: Recording } = {
        ...independent,
        recording: {
          ...independent.recording,
          steps: [1, 2].map(panelId => ({
            panelId,
            action,
            delay: 10,
          })),
        },
      };

      if (dynamic.includes(extension)) {
        await assert.rejects(write(multi), /固定/);
      } else {
        assert.deepEqual(expectSuccess((await read(multi))).snapshot, multi);
      }

      multi.recording.steps[1].panelId = 77;
      assert.ok(expectSuccess((await read(multi))).warning);
    }
  });

  test('轨迹随分享链接往返，超限时只省略轨迹，保留操作', async () => {
    const snapshot = createSnapshot();
    const environment = environments.find(env => env.framework === snapshot.framework);
    assert.ok(environment);
    const action: SyncAction = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.25,
      target: 'background',
    };
    const recording: Recording = {
      enabled: true,
      primaryId: 1,
      steps: [{
        delay: 60000,
        action,
      }],
    };
    const trail: NonNullable<Recording['trail']> = Array.from({ length: 1200 }, (_, i) => [50, i, 300]);

    for (const source of ['demo', 'x'.repeat(255 * 1024)]) {
      const url = await createShareUrl({
        ...snapshot,
        source,
        recording: {
          ...recording,
          trail,
        },
      }, environment, 'https://example.org/');
      const result = await parseShare(new URL(url).hash, environments);

      assert.deepEqual(expectSuccess(result).snapshot.recording, source === 'demo'
        ? {
            ...recording,
            trail,
          }
        : recording);
    }
  });

  test('版本列表返回时只解析仍选择 latest 的面板', async (t) => {
    const { createWorkspaceStore } = await import('@playground/core/store/workspace');
    const snapshot = createSnapshot();
    const environment = environments.find(env => env.framework === snapshot.framework);
    assert.ok(environment);
    snapshot.panels = [1, 2].map(id => ({
      id,
      version: 'latest',
    }));
    const store = createWorkspaceStore({
      environment: environment,
      snapshot,
      themeMode: 'light',
    });
    const { controls, updateVersion, setCatalog } = store.getState();
    t.after(() => controls.dispose());
    updateVersion(1, { version: '1.18.0' });
    setCatalog({
      catalog: {
        latest: '1.19.0',
        releases: ['1.19.0'],
      },
      error: null,
    });
    assert.deepEqual(store.getState().panels.map(panel => panel.version), ['1.18.0', '1.19.0']);
  });

  test('固定版本提示按面板汇总受影响的依赖类型，手动选用的图标包单独归类', () => {
    const env = project.environments.find(item => item.framework === 'react')!;
    const original = {
      extensions: ['tdesign-icons-react@latest', '@tdesign-react/chat@latest'],
      id: 1,
      version: '1.0.0',
    };
    const icons = {
      ...original,
      extensions: ['tdesign-icons-react@1.0.0', '@tdesign-react/chat@latest'],
    };

    assert.equal(pinnedVersionMessage([original], [icons], env), '锁定本次加载的图标包版本');

    const preview = {
      extensions: ['@tdesign-react/chat@latest'],
      id: 2,
      version: 'https://pkg.pr.new/tdesign-react@12',
    };
    const pinned = {
      ...preview,
      extensions: ['@tdesign-react/chat@1.0.0'],
      version: 'https://pkg.pr.new/tdesign-react@abcdef1',
    };

    assert.equal(pinnedVersionMessage([original, preview], [icons, pinned], env), '锁定本次加载的测试包、扩展包和图标包版本');
  });

  test('普通分享固定已运行依赖，保留未引用的候选和未就绪面板', async () => {
    const { resolvedPanels, unchangedTargets } = await import('@playground/core/store/record');
    const env = createEnvironment({ extension: () => ({ title: 'Extra' }) });
    const panel = {
      id: 1,
      version: 'https://pkg.pr.new/tdesign-react@12',
      iconVersion: '0.4.12',
      extensions: ['@tdesign-react/chat@latest', '@tdesign/other@latest'],
    };
    const pinned = {
      id: 1,
      version: 'https://pkg.pr.new/tdesign-react@abcdef1',
      extensions: ['@tdesign-react/chat@1.0.1'],
    };
    const panels = [panel, {
      ...panel,
      id: 2,
    }];
    const actual = resolvedPanels(panels, {
      1: pinned,
      2: {
        ...pinned,
        id: 2,
      },
    }, [1], env);

    assert.equal(pinnedVersionMessage(panels, actual, env), '锁定本次加载的测试包和扩展包版本');
    assert.deepEqual(actual, [
      {
        ...pinned,
        iconVersion: '0.4.12',
        extensions: ['@tdesign-react/chat@1.0.1', '@tdesign/other@latest'],
      },
      panels[1],
    ]);
    assert.ok(unchangedTargets(panels, actual, [2]));
    assert.ok(!unchangedTargets(panels, actual, [1]));
    assert.ok(!unchangedTargets(panels, [{
      ...panel,
      extensions: [],
    }], [1]));
    assert.ok(!unchangedTargets(panels, [{
      ...panel,
      runtimeVersion: '17.0.2',
    }], [1]));

    const runtime = resolvedPanels([{
      id: 1,
      version: '1.0.0',
    }], { 1: {
      id: 1,
      version: '1.0.0',
      runtimeVersion: '17.0.2',
    } }, [1], env);

    assert.equal(runtime[0].runtimeVersion, '17.0.2');
    const pinnedRuntime = pinPanel({
      ...panel,
      runtimeVersion: '17.0.2',
    }, 'abcdef1');

    assert.equal(pinnedRuntime.runtimeVersion, '17.0.2');
  });
});
