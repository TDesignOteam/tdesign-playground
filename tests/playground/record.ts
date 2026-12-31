import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { MessageBridge } from '@playground/common/bridge';
import { isSyncCommand, isSyncEvent } from '@playground/common/protocol';
import { isRecording, MAX_DURATION, PLAYBACK_COMPLETION_DELAY_MS, Recorder } from '@playground/common/record';
import { InteractionController } from '@playground/core/modules/comparison/controllers/interaction';
import { createShareUrl, parseShare } from '@playground/core/modules/share';
import { pinPanel, sharePanels } from '@playground/core/store/record';

import { createEnvironment } from '../helpers/environment';
import { mockGlobals } from './helpers/globals';

import type { ApplyCommand, SyncAction, SyncCommand } from '@playground/common/protocol';
import type { Recording } from '@playground/common/record';
import type { InteractionState } from '@playground/core/modules/comparison/controllers/interaction';

type Receivers = Record<number, (message: unknown) => void>;

interface SelectionBox {
  label: string;
  offsetWidth: number;
  style: Record<string, string>;
  append(child: { textContent: string }): void;
  remove(): void;
}

const action: SyncAction = {
  type: 'click',
  button: 0,
  buttons: 0,
  detail: 1,
  x: 0.5,
  y: 0.25,
  target: 'background',
};

function recordingFrom(state: InteractionState) {
  assert.ok(state.recording);
  return state.recording;
}

function attachPreview(controller: InteractionController, id: number, onCommand: (command: SyncCommand) => void) {
  const { port1 } = new MessageChannel();

  // 同步派发消息，避免端口的异步任务影响模拟时钟
  port1.postMessage = (message: unknown) => {
    if (message === 'ping') return;

    assert.ok(isSyncCommand(message));
    onCommand(message);
  };

  controller.attach(id, new MessageBridge(port1));
  return (data: unknown) => {
    port1.dispatchEvent(new MessageEvent('message', { data }));
  };
}

function previewConnection(
  controller: InteractionController,
  receive: Receivers,
  onApply?: (id: number, action: SyncAction) => void,
  onPointer?: (id: number) => void,
) {
  return (id: number) => {
    receive[id] = attachPreview(controller, id, (message) => {
      if (message.type === 'pointer') onPointer?.(id);
      if (message.type === 'apply') onApply?.(id, message.action);
    });
    receive[id]({ type: 'ready' });
  };
}

describe('record', () => {
  test('录制保留首次等待和长间隔，剔除结束录制时的失焦', () => {
    const recorder = new Recorder(0);
    recorder.append(action, 2000);
    recorder.append(action, 2050);
    recorder.append(action, 9000);
    recorder.append({
      type: 'focus',
      target: null,
      visible: false,
    }, 9100);
    const steps = recorder.finish();
    assert.deepEqual(steps.map(step => step.delay), [2000, 50, 6950]);
    const ids = new Set([1, 3]);
    const recording: Recording = {
      primaryId: 3,
      enabled: false,
      steps,
    };

    assert.ok(isRecording(JSON.parse(JSON.stringify(recording)), ids));
    assert.ok(isRecording({
      ...recording,
      enabled: true,
    }, ids));
    assert.equal(isRecording({
      ...recording,
      primaryId: 2,
    }, ids), false);
    assert.equal(isRecording({
      ...recording,
      enabled: 'false',
    }, ids), false);
    assert.equal(isRecording({
      ...recording,
      steps: Array(1),
    }, ids), false);
    assert.equal(isRecording({
      ...recording,
      enabled: true,
    }, new Set([3])), true);
  });

  test('轨迹独立限长，不占用操作步数或改变操作间隔，拒绝非法时间、坐标和面板', () => {
    const recorder = new Recorder(0);
    recorder.append(action, 100, 1);
    for (let i = 0; i <= 1500; i++) {
      recorder.move(100, 200, i * 40, 1);
    }

    assert.ok(recorder.append(action, MAX_DURATION, 1));
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      trail: recorder.trail,
      steps: recorder.finish(),
    };

    assert.deepEqual(recording.steps.map(step => step.delay), [100, MAX_DURATION - 100]);
    assert.equal(recording.trail!.length, 1201);
    assert.equal(isRecording({
      ...recording,
      trail: [[50, 1, 1, 2]],
    }, new Set([1, 2])), false);
    const ids = new Set([1]);
    assert.ok(isRecording(recording, ids));
    for (const trail of [null, [null], [...recorder.trail, [60000, 1, 1, 1]], [[2, 0, 0, 1], [-1, 0, 0, 1]], [[60000, 0, 0, 1], [1, 0, 0, 1]], [[0, 0, 0]], [[1, 1, 1, 3]], [[60001, 0, 0, 1]]]) {
      assert.equal(isRecording({
        ...recording,
        trail,
      }, ids), false);
    }

    for (const x of [NaN, -1, 1.2, 4097, '0']) {
      const message = {
        type: 'pointer',
        x,
        y: 0,
      };

      assert.equal(isSyncEvent(message), false);
      assert.equal(isSyncCommand(message), false);
      assert.equal(isRecording({
        ...recording,
        trail: [[0, x, 0, 1]],
      }, ids), false);
    }
  });

  test('文件步骤只接受有效的扩展名列表，允许清空选择', () => {
    const target = {
      path: [{
        count: 1,
        index: 0,
        tag: 'input',
      }],
      scope: 'demo',
    };

    function valid(selection: object) {
      return isRecording({
        enabled: false,
        primaryId: 1,
        steps: [{
          action: {
            target,
            type: 'files',
            ...selection,
          },
          delay: 0,
        }],
      }, new Set([1]));
    }

    assert.ok(valid({ extensions: [] }));
    assert.ok(valid({ extensions: ['.txt', ''] }));
    assert.equal(valid({}), false);
    assert.equal(valid({ extensions: ['.txt,.csv'] }), false);
    assert.equal(valid({ extensions: [null] }), false);
    assert.equal(valid({
      extensions: ['.txt'],
      files: [],
    }), false);
  });

  test('分享拒绝未知动作、无效定位、异常延时及超限录制', () => {
    const step = {
      delay: 80,
      action,
    };

    for (const value of [
      null,
      [],
      [null],
      [{
        ...step,
        action: { type: 'script' },
      }],
      [{
        ...step,
        action: {
          ...action,
          target: {},
        },
      }],
      [{
        ...step,
        action: {
          ...action,
          x: Infinity,
        },
      }],
      ...[-1, 1.5, 60001].map(delay => [{
        ...step,
        delay,
      }]),
      Array(21).fill({
        ...step,
        delay: 3000,
      }),
    ]) {
      assert.equal(isRecording({
        primaryId: 1,
        enabled: false,
        steps: value,
      }, new Set([1])), false);
    }

    const recorder = new Recorder(0);

    for (let i = 0; i < 400; i++) {
      assert.ok(recorder.append(action, i));
    }

    const recording = {
      primaryId: 1,
      enabled: false,
      steps: recorder.finish(),
    };

    assert.equal(recording.steps.length, 400);
    assert.ok(isRecording(recording, new Set([1])));

    const timed = new Recorder(100);
    assert.ok(timed.append(action, 60100));
    assert.equal(timed.append(action, 60101), false);
  });

  test('超过三百步的录制可通过分享链接恢复', async () => {
    const environment = createEnvironment({ framework: 'react' });
    const recorder = new Recorder(0);

    for (let i = 0; i < 400; i++) {
      recorder.append(action, i, 1);
    }

    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: recorder.finish(),
    };
    const snapshot = {
      framework: environment.framework,
      panels: [{
        id: 1,
        version: '1.0.0',
      }],
      primaryId: 1,
      recording,
      source: 'example',
      syncEnabled: false,
      theme: 'light' as const,
      visualDiff: false,
    };
    const url = await createShareUrl(snapshot, environment, 'https://example.org/');
    const result = await parseShare(new URL(url).hash, [environment]);
    assert.ok('snapshot' in result);
    assert.deepEqual(result.snapshot.recording, recording);
  });

  test('可录制面板按面板顺序排列，不受就绪顺序影响', (t) => {
    const receive: Receivers = {};
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: false,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1, 2, 3], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive);
    connect(3);
    connect(1);
    assert.deepEqual(state.recordableIds, [1, 3]);

    connect(2);
    assert.deepEqual(state.recordableIds, [1, 2, 3]);
  });

  for (const enabled of [false, true]) {
    test((enabled ? '同步' : '独立') + '录制与复现使用相同面板，分享后恢复原模式', (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      let now = 0;
      t.mock.method(performance, 'now', () => now);
      const pointers: number[] = [];
      const targets = enabled ? [1, 3] : [3];
      const applied: number[] = [];
      const receive: Receivers = {};
      let state: InteractionState = {
        recordableIds: [],
        waiting: false,
        enabled,
        primaryId: 3,
        failures: new Map(),
        pausedIds: [],
        revisions: {},
      };
      const controller = new InteractionController([1, 3], state, () => {}, () => {}, (next) => {
        state = next;
      });

      t.after(() => controller.dispose());

      const connect = previewConnection(controller, receive, id => applied.push(id), id => pointers.push(id));
      [1, 3].forEach(connect);
      controller.startRecording();
      assert.deepEqual(Object.keys(state.revisions).map(Number), [1, 3]);
      [1, 3].forEach(connect);
      controller.setEnabled(!enabled);
      controller.setPrimary(1);
      now = 50;
      receive[1]({
        type: 'pointer',
        x: 50,
        y: 70,
      });
      receive[3]({
        type: 'pointer',
        x: 10,
        y: 20,
      });
      assert.equal(controller.busy, false);
      assert.deepEqual(pointers.splice(0), enabled ? [1] : []);
      now = 100;
      receive[3]({
        type: 'action',
        action,
      });
      assert.deepEqual(applied.splice(0), enabled ? [1] : []);
      if (enabled) {
        receive[1]({
          type: 'result',
          id: 1,
        });
      }

      controller.stopRecording();
      assert.equal(recordingFrom(state).trail!.length, 1);
      assert.equal(recordingFrom(state).primaryId, 3);
      assert.equal(recordingFrom(state).enabled, enabled);

      controller.setPrimary(1);
      controller.setEnabled(!enabled);
      controller.startRecording(true);
      targets.forEach(connect);
      now += 50;
      t.mock.timers.tick(50);
      assert.deepEqual(applied, []);
      now += 50;
      t.mock.timers.tick(50);
      assert.equal(state.primaryId, enabled ? 3 : 1);
      assert.equal(state.enabled, enabled);
      assert.deepEqual(applied, targets);
      assert.deepEqual(pointers, targets);
    });
  }

  test('指定面板独立采集完整时间间隔，等待目标面板提交最后的操作后生成同步录制', async (t) => {
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const controller = new InteractionController([1, 2], {
      enabled: true,
      failures: new Map(),
      pausedIds: [],
      primaryId: 1,
      recordableIds: [],
      revisions: {},
      waiting: true,
    }, () => {}, () => {}, () => {});

    t.after(() => controller.dispose());
    const other = attachPreview(controller, 1, () => {});
    let flush: Extract<SyncCommand, { type: 'flush' }> | undefined;
    const target = attachPreview(controller, 2, (command) => {
      if (command.type === 'flush') flush = command;
    });

    other({ type: 'ready' });
    target({ type: 'ready' });
    controller.startCapture(2);

    now = 100;
    target({
      action,
      type: 'action',
    });
    now = 300;
    other({
      action,
      type: 'action',
    });
    const result = controller.stopCapture();
    assert.ok(flush);
    other({
      id: flush.id,
      type: 'flushed',
    });
    target({
      id: flush.id + 1,
      type: 'flushed',
    });
    // 先让错误回执可能触发的结束流程执行，再提交最后一步
    await Promise.resolve();
    now = 500;
    target({
      action,
      type: 'action',
    });
    target({
      id: flush.id,
      type: 'flushed',
    });

    const recording = await result;
    assert.equal(recording.enabled, true);
    assert.equal(recording.primaryId, 2);
    assert.deepEqual(recording.steps.map(step => step.delay), [100, 400]);
    assert.ok(isRecording(recording, new Set([1, 2])));
  });

  test('当前面板回放允许完整录制时长并等待末步确认，取消时拒绝完成', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const controller = new InteractionController([1], {
      enabled: false,
      failures: new Map(),
      pausedIds: [],
      primaryId: 1,
      recordableIds: [],
      revisions: {},
      waiting: false,
    }, () => {}, () => {}, () => {});

    t.after(() => controller.dispose());

    let applied: ApplyCommand | undefined;
    const receive = attachPreview(controller, 1, (command) => {
      if (command.type === 'apply') applied = command;
    });

    receive({ type: 'ready' });
    const recording = {
      enabled: true,
      primaryId: 1,
      steps: [{
        action,
        delay: MAX_DURATION,
      }],
    };
    const result = controller.replayCurrent(recording);
    t.mock.timers.tick(MAX_DURATION);
    assert.ok(applied);
    t.mock.timers.tick(500);
    receive({
      id: applied.id,
      type: 'result',
    });
    t.mock.timers.tick(PLAYBACK_COMPLETION_DELAY_MS);
    await result;

    const cancelled = controller.replayCurrent(recording);
    controller.stopRecording();
    await assert.rejects(cancelled);
  });

  test('慢面板确认期间仍播放轨迹，停止后清理未播点', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const receive: Receivers = {};
    const points: number[] = [];
    const recording: Recording = {
      enabled: true,
      primaryId: 1,
      steps: [{
        action,
        delay: 10,
      }],
      trail: Array.from({ length: 6 }, (_, i) => [50, i, i]),
    };
    const state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: true,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
      recording,
    };
    let actions = 0;
    const controller = new InteractionController([1, 2], state, () => actions++, () => {}, () => {});
    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive, undefined, id => points.push(id));
    controller.startRecording(true);
    [1, 2].forEach(connect);
    for (now = 50; now <= 250; now += 50) {
      t.mock.timers.tick(50);
    }

    assert.deepEqual(points, [1, 2, 1, 2, 1, 2, 1, 2, 1, 2]);
    assert.equal(actions, 1);
    controller.stopRecording();
    t.mock.timers.tick(500);
    assert.equal(points.length, 10);
  });

  test('最后一次操作已确认时，保留尾部轨迹并在播放后结束', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const receive: Receivers = {};
    const points: number[] = [];
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: [{
        action,
        delay: 10,
      }],
      trail: [[800, 1, 2, 1]],
    };
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: false,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
      recording,
    };
    const controller = new InteractionController([1], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    controller.startRecording(true);
    previewConnection(controller, receive, undefined, id => points.push(id))(1);
    now = 10;
    t.mock.timers.tick(10);
    receive[1]({
      type: 'result',
      id: 1,
    });
    now = 800;
    t.mock.timers.tick(790);
    assert.equal(state.phase, 'playing');
    assert.deepEqual(points, [1]);
    t.mock.timers.tick(PLAYBACK_COMPLETION_DELAY_MS);
    assert.equal(state.phase, undefined);
  });

  test('实时移动按时间段保留终点，分面板操作不会互相覆盖', () => {
    const recorder = new Recorder(0);
    recorder.move(1, 2, 10, 1);
    recorder.move(3, 4, 25, 1);
    recorder.move(5, 6, 40, 2);
    recorder.move(7, 8, 65, 2);
    recorder.append(action, 100, 1);
    recorder.append(action, 150, 2);
    assert.deepEqual(recorder.trail, [[25, 3, 4, 1], [15, 5, 6, 2], [25, 7, 8, 2]]);
  });

  test('轨迹按相邻时间差保存，过滤未操作面板后保留原始间隔', () => {
    const recorder = new Recorder(100);
    recorder.move(1, 2, 150, 1);
    recorder.move(2, 3, 200, 2);
    recorder.move(3, 4, 250, 1);
    recorder.append(action, 300, 1);
    assert.deepEqual(recorder.trail, [[50, 1, 2, 1], [100, 3, 4, 1]]);
  });

  test('录制到时自动保留已录操作并恢复工作区', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: false,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const receive: Receivers = {};
    const controller = new InteractionController([1], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive);
    connect(1);
    controller.startRecording();
    connect(1);
    receive[1]({
      type: 'action',
      action,
    });
    t.mock.timers.tick(MAX_DURATION);
    assert.equal(state.phase, undefined);
    assert.equal(recordingFrom(state).steps.length, 1);
  });

  test('独立录制按顺序回放，仅重置涉及的面板，删除目标时清空录制', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.mock.method(performance, 'now', () => 0);
    const applied: number[] = [];
    const receive: Receivers = {};
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: false,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1, 3, 5], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive, id => applied.push(id));
    [1, 3, 5].forEach(connect);
    controller.startRecording();
    [1, 3, 5].forEach(connect);
    const order = [5, 3, 5];

    for (const id of order) {
      receive[id]({
        type: 'action',
        action,
      });
    }

    controller.stopRecording();
    assert.deepEqual(recordingFrom(state).steps.map(step => step.panelId), order);
    controller.startRecording(true);
    assert.deepEqual(state.revisions, {
      1: 1,
      3: 2,
      5: 2,
    });
    [3, 5].forEach(connect);
    order.forEach((panelId, index) => {
      t.mock.timers.tick(1);
      receive[panelId]({
        type: 'result',
        id: index + 1,
      });
    });
    assert.deepEqual(applied, order);
    t.mock.timers.tick(PLAYBACK_COMPLETION_DELAY_MS);
    const saved = recordingFrom(state);
    controller.setEnabled(true);
    controller.removePreview(1);
    assert.deepEqual(state.recording, saved);
    controller.removePreview(3);
    assert.equal(state.recording, undefined);
    controller.startRecording(true);
    assert.equal(state.phase, undefined);
  });

  test('分享操作随当前面板更新依赖，切换时不沿用旧包', async (t) => {
    const { createWorkspaceStore } = await import('@playground/core/store/workspace');
    const chat = 'https://pkg.pr.new/tdesign-vue-next@7179';
    const panel = {
      id: 1,
      version: chat,
    };
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: [{
        action,
        delay: 0,
        panelId: 1,
      }],
    };
    const snapshot = {
      panels: [panel],
      primaryId: 1,
      recording,
      source: '',
      syncEnabled: false,
      visualDiff: true,
    };
    const store = createWorkspaceStore({
      environment: createEnvironment({
        framework: 'vue-next',
        repository: 'Tencent/tdesign-vue-next',
        packageName: 'tdesign-vue-next',
      }),
      snapshot,
      themeMode: 'light',
    });
    const { controls, setLoaded, updateVersion, updateCompilation } = store.getState();
    t.after(() => controls.dispose());
    const share = () => {
      const { panels, loaded, comparison } = store.getState();
      return sharePanels(panels, loaded, comparison.recording!)[0];
    };

    setLoaded(pinPanel(panel, 'abc1234'));
    assert.equal(share().version, chat.replace('7179', 'abc1234'));
    updateVersion(1, { version: '1.21.1' });
    assert.equal(share().version, '1.21.1');
    updateCompilation({ artifact: {
      source: 'changed',
      framework: 'vue-next',
      id: 1,
      refreshId: 0,
      dependencies: [],
      javascript: '',
    } });
    assert.equal(store.getState().comparison.recording, recording);
  });

  for (const outcome of ['late-result', 'missing-result']) {
    test('同步超时等待面板恢复响应后区分 ' + outcome, (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.mock.method(console, 'error', () => {});
      const receive: Receivers = {};
      let state: InteractionState = {
        recordableIds: [],
        waiting: false,
        enabled: true,
        primaryId: 1,
        failures: new Map(),
        pausedIds: [],
        revisions: {},
      };
      const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
        state = next;
      });

      t.after(() => controller.dispose());
      const connect = previewConnection(controller, receive);
      [1, 2].forEach(connect);
      receive[1]({
        type: 'action',
        action,
      });
      t.mock.timers.tick(9000);
      receive[2]('pong');
      assert.deepEqual(state.pausedIds, []);
      t.mock.timers.tick(2000);
      assert.deepEqual(state.pausedIds, []);
      if (outcome === 'late-result') {
        receive[2]({
          type: 'result',
          id: 1,
        });
      }

      receive[2]('pong');
      assert.deepEqual(state.pausedIds, outcome === 'late-result' ? [] : [2]);
    });
  }

  for (const outcome of ['success', 'error', 'timeout']) {
    test('结束录制等待全部同步结果，保留连续拖动并处理 ' + outcome, (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const receive: Receivers = {};
      const applied: SyncAction[] = [];
      let state: InteractionState = {
        recordableIds: [],
        waiting: false,
        enabled: true,
        primaryId: 1,
        failures: new Map(),
        pausedIds: [],
        revisions: {},
      };
      const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
        state = next;
      });

      t.after(() => controller.dispose());
      const connect = previewConnection(controller, receive, (_, action) => applied.push(action));
      [1, 2].forEach(connect);
      controller.startRecording();
      [1, 2].forEach(connect);
      const events = [action, {
        type: 'drag',
        x: 0.1,
        y: 0.2,
      }, {
        type: 'drag',
        x: 0.3,
        y: 0.4,
      }];

      events.forEach(action => receive[1]({
        type: 'action',
        action,
      }));
      controller.stopRecording();
      assert.equal(state.phase, 'finishing');
      receive[1]({
        type: 'action',
        action,
      });
      receive[2]({
        type: 'result',
        id: 1,
      });
      receive[2]({
        type: 'result',
        id: 2,
      });
      assert.deepEqual(applied, events);
      assert.equal(state.recording, undefined);
      if (outcome === 'success') {
        receive[2]({
          type: 'result',
          id: 3,
        });
        assert.deepEqual(recordingFrom(state).steps.map(step => step.action), events);
      } else {
        if (outcome === 'timeout') {
          t.mock.timers.tick(10_000);
          receive[2]('pong');
        } else {
          receive[2]({
            type: 'result',
            id: 3,
            error: new Error('late'),
          });
        }

        assert.ok(state.recordingError);
        assert.equal(state.recording, undefined);
      }

      assert.equal(state.phase, undefined);
    });
  }

  test('回放从预览就绪开始计时，面板确认耗时不叠加到下一步', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: [2000, 5000].map(delay => ({
        action,
        delay,
      })),
    };
    const applied: number[] = [];
    const playback: string[] = [];
    const state: InteractionState = {
      recordableIds: [],
      waiting: false,
      ...recording,
      recording,
      revisions: {},
      failures: new Map(),
      pausedIds: [],
    };
    const controller = new InteractionController([1], state, () => {}, () => {}, () => {});
    t.after(() => controller.dispose());
    controller.startRecording(true);
    const receive = attachPreview(controller, 1, (message) => {
      if (message.type === 'apply') applied.push(message.id);
      if (message.type === 'sync') playback.push(message.playback);
    });

    function advance(ms: number) {
      now += ms;
      t.mock.timers.tick(ms);
    }

    advance(16000);
    receive({ type: 'ready' });
    assert.equal(controller.busy, false);
    advance(1999);
    assert.deepEqual(applied, []);
    advance(1);
    assert.deepEqual(applied, [1]);
    assert.equal(controller.busy, true);
    advance(800);
    receive({
      type: 'result',
      id: 1,
    });
    assert.equal(controller.busy, false);
    advance(4199);
    assert.deepEqual(applied, [1]);
    advance(1);
    assert.deepEqual(applied, [1, 2]);
    receive({
      type: 'result',
      id: 2,
    });
    advance(PLAYBACK_COMPLETION_DELAY_MS);
    assert.deepEqual(playback.slice(-2), ['playing', 'completed']);
  });

  test('分享编译失败立即退出准备状态，保留编译错误和原录制', async (t) => {
    const { createWorkspaceStore } = await import('@playground/core/store/workspace');
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: [{
        action,
        delay: 100,
      }],
    };
    const snapshot = {
      recording,
      source: 'invalid',
      primaryId: 1,
      panels: [{
        id: 1,
        version: '1.0.0',
      }],
      syncEnabled: false,
      visualDiff: true,
    };
    const store = createWorkspaceStore({
      environment: createEnvironment(),
      snapshot,
      themeMode: 'light',
    });
    const { controls, updateCompilation } = store.getState();
    t.after(() => controls.dispose());
    controls.playRecording();
    assert.equal(store.getState().comparison.phase, 'loading');
    updateCompilation({
      error: 'syntax error',
      compiling: false,
    });
    const { comparison, compilation } = store.getState();
    assert.equal(comparison.phase, undefined);
    assert.equal(comparison.recording, recording);
    assert.equal(compilation.error, 'syntax error');
  });

  test('录制固定的默认图标走原始脚本入口且不再请求 latest', async (t) => {
    const { loadPreviewIcons } = await import('@playground/core/modules/preview/services/icons');
    const icons = {
      name: 'tdesign-icons-vue-next',
      file: 'dist/index.min.js',
    };
    const urls: string[] = [];

    t.mock.method(globalThis, 'fetch', async (url: string) => {
      urls.push(url);
      return new Response('demo', { headers: { 'content-type': 'text/javascript' } });
    });
    const result = await loadPreviewIcons(createEnvironment({ icons }), [icons.name], '0.4.12');

    assert.deepEqual(result, {
      script: 'demo',
      version: '0.4.12',
    });
    assert.deepEqual(urls, ['https://cdn.jsdelivr.net/npm/tdesign-icons-vue-next@0.4.12/dist/index.min.js']);
  });

  test('回放选择提示去重，正常结束后自行消失，中止时立即移除', async (t) => {
    const { ReplayIndicators } = await import('@playground/iframe/modules/interaction/pointer');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const boxes = new Set<SelectionBox>();

    function createBox(): SelectionBox {
      return {
        label: '',
        offsetWidth: 100,
        style: {},

        append(child) {
          this.label = child.textContent;
        },

        remove() {
          boxes.delete(this);
        },
      };
    }

    mockGlobals(t, {
      window: new EventTarget(),
      innerWidth: 400,
      document: {
        documentElement: { append: (box: SelectionBox) => boxes.add(box) },

        createElement(tag: string) {
          if (tag !== 'select') return createBox();
          return {
            selectedOptions: [{ label: '80 ms' }],

            getBoundingClientRect: () => ({
              left: 8,
              top: 40,
              width: 80,
              height: 30,
            }),
          };
        },
      },
    });
    const hints = new ReplayIndicators();
    const select = globalThis.document.createElement('select');
    hints.showSelection(select, '280 ms');
    assert.equal(boxes.size, 0);
    hints.reset('playing', true);
    hints.showSelection(select, '280 ms');
    const [box] = boxes;
    assert.equal(box.label, '280 ms → 80 ms');
    hints.showSelection(select, '80 ms');
    hints.reset('completed', false);
    assert.deepEqual([...boxes], [box]);
    t.mock.timers.tick(1100);
    assert.equal(boxes.size, 0);
    hints.reset('playing', true);
    hints.showSelection(select, '600 ms');
    hints.reset('idle', false);
    assert.equal(boxes.size, 0);
  });

  test('跟随面板未响应时限制积压操作，重复就绪不能重置队列', (t) => {
    t.mock.method(console, 'error', () => {});
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: true,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const receive: Receivers = {};
    const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    [1, 2].forEach(previewConnection(controller, receive));

    for (let i = 0; i <= 300; i++) {
      receive[1]({
        type: 'action',
        action,
      });
    }

    assert.deepEqual(state.pausedIds, []);
    receive[1]({ type: 'ready' });
    receive[1]({
      type: 'action',
      action,
    });
    assert.deepEqual(state.pausedIds, [1]);
    assert.equal(controller.busy, false);
  });

  test('同步录制删至单面板后仍可分享，再加面板时恢复同步回放', (t) => {
    const recording: Recording = {
      enabled: true,
      primaryId: 1,
      steps: [{
        delay: 0,
        action,
      }],
    };
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      recording,
      enabled: true,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    controller.removePreview(1);
    assert.equal(state.enabled, true);
    assert.deepEqual(state.recording, {
      ...recording,
      primaryId: 2,
    });
    assert.ok(isRecording(state.recording, new Set([2])));
    controller.addPreview(3);
    assert.deepEqual(state.revisions, {
      2: 1,
      3: 1,
    });
    controller.startRecording(true);
    assert.equal(state.enabled, true);
    assert.deepEqual(state.revisions, {
      2: 2,
      3: 2,
    });
  });

  for (const enabled of [true, false]) {
    test(`面板数量变化和回放启动保留同步${enabled ? '开启' : '关闭'}状态`, (t) => {
      const recording: Recording = {
        enabled,
        primaryId: 1,
        steps: [{
          delay: 0,
          action,
        }],
      };
      let state: InteractionState = {
        recordableIds: [],
        waiting: false,
        recording,
        enabled,
        primaryId: 1,
        failures: new Map(),
        pausedIds: [],
        revisions: {},
      };
      const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
        state = next;
      });

      t.after(() => controller.dispose());

      controller.removePreview(2);
      assert.equal(state.enabled, enabled);
      controller.startRecording(true);
      assert.equal(state.enabled, enabled);
      controller.stopRecording();
      controller.addPreview(3);
      assert.equal(state.enabled, enabled);
    });
  }

  for (const confirmed of [2, 3]) {
    test(`面板 ${confirmed} 已确认时删除面板 3，保留剩余面板的操作顺序和未完成任务`, (t) => {
      const receive: Receivers = {};
      const sent: Record<number, ApplyCommand[]> = {
        1: [],
        2: [],
        3: [],
      };
      let state: InteractionState = {
        recordableIds: [],
        waiting: false,
        enabled: true,
        primaryId: 1,
        failures: new Map(),
        pausedIds: [],
        revisions: {},
      };
      const controller = new InteractionController([1, 2, 3], state, () => {}, () => {}, (next) => {
        state = next;
      });

      t.after(() => controller.dispose());
      for (const id of [1, 2, 3]) {
        receive[id] = attachPreview(controller, id, (message) => {
          if (message.type === 'apply') sent[id].push(message);
        });
        receive[id]({ type: 'ready' });
      }

      sent[2].length = 0;
      sent[3].length = 0;
      const actions = [
        {
          ...action,
          type: 'mouse',
          event: 'mousedown',
          buttons: 1,
        },
        {
          ...action,
          type: 'mouse',
          event: 'mouseup',
        },
        action,
      ];

      for (const event of actions) {
        receive[1]({
          type: 'action',
          action: event,
        });
      }

      receive[confirmed]({
        type: 'result',
        id: sent[confirmed][0].id,
      });
      controller.removePreview(3);
      assert.deepEqual(state.recordableIds, [1, 2]);
      assert.equal(controller.busy, true);
      assert.equal(sent[2].length, confirmed === 2 ? 2 : 1);
      receive[3]({
        type: 'result',
        id: sent[3][0].id,
      });
      for (const message of sent[2]) {
        assert.equal(message.type, 'apply');
        receive[2]({
          type: 'result',
          id: message.id,
        });
      }

      assert.deepEqual(sent[2].map(message => message.action), actions);
      assert.equal(sent[3].length, 1);
      assert.equal(controller.busy, false);
      assert.equal(state.enabled, true);
      assert.deepEqual(state.pausedIds, []);
    });
  }

  test('连续拖动按时间降采样，保留首尾、方向变化和总时长', () => {
    const recorder = new Recorder(0);
    const drag = (x: number, y: number): SyncAction => ({
      type: 'drag',
      x,
      y,
    });
    const points = [[1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 1]];
    points.forEach(([x, y], index) => recorder.append(drag(x, y), index * 5, 1));
    recorder.append(drag(3, 0), 30, 2);
    for (let i = 1; i <= 600; i++) {
      assert.ok(recorder.append(drag(i, 0), 30 + i * 10, 2));
    }

    assert.ok(recorder.append(action, 6300, 2));

    const steps = recorder.finish();
    assert.deepEqual(steps.slice(0, 5).map(step => step.action), [drag(1, 0), drag(3, 0), drag(3, 2), drag(3, 1), drag(3, 0)]);
    assert.equal(steps[4].panelId, 2);
    assert.deepEqual(steps.at(-2)!.action, drag(600, 0));
    assert.equal(steps.at(-1)!.delay, 270);
    assert.equal(steps.reduce((sum, step) => sum + step.delay, 0), 6300);
  });

  test('达到录制上限时只保留已确认的输入法操作', () => {
    const recorder = new Recorder(0);
    const start = {
      data: '',
      event: 'compositionstart',
      target: {
        path: [{
          count: 1,
          index: 0,
          tag: 'input',
        }],
        scope: 'demo',
      },
      type: 'composition',
    } satisfies SyncAction;
    const end = {
      ...start,
      data: '字',
      event: 'compositionend',
      value: '字',
    } satisfies SyncAction;

    recorder.append(start, 0);
    recorder.append(end, 100);
    recorder.append(start, 200);
    recorder.append({
      ...start,
      data: 'a',
      event: 'compositionupdate',
    }, 300);
    assert.equal(recorder.append(end, MAX_DURATION + 1), false);
    assert.deepEqual(recorder.finish().map(step => step.action), [start, end]);
  });

  test('体积超限时保留完整操作，去掉未结束的拖动及尾部轨迹', (t) => {
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const receive: Receivers = {};
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: false,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive);
    connect(1);
    controller.startRecording();
    connect(1);
    for (let i = 0; i < 400; i++) {
      receive[1]({
        type: 'action',
        action,
      });
    }

    now = 100;
    receive[1]({
      type: 'pointer',
      x: 2,
      y: 4,
    });
    receive[1]({
      type: 'action',
      action: {
        ...action,
        type: 'mouse',
        event: 'mousedown',
        buttons: 1,
      },
    });
    receive[1]({
      type: 'action',
      action: {
        type: 'drag',
        x: 10,
        y: 10,
      },
    });
    const target = {
      scope: 'demo',
      path: [{
        tag: 'input',
        count: 1,
        index: 0,
      }],
    };

    for (let i = 0; i < 8 && state.phase; i++) {
      receive[1]({
        type: 'action',
        action: {
          type: 'input',
          target,
          value: 'x'.repeat(20_000),
        },
      });
    }

    assert.equal(state.phase, undefined);
    assert.match(state.recordingError!, /上限/);
    assert.equal(recordingFrom(state).steps.length, 400);
    assert.equal(recordingFrom(state).trail, undefined);
    assert.ok(isRecording(state.recording, new Set([1])));
  });

  test('输入体积超限时仍同步最后一次输入，收到确认后保存此前的完整步骤', (t) => {
    const receive: Receivers = {};
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: true,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    let sent = 0;
    const connect = previewConnection(controller, receive, () => sent++);
    [1, 2].forEach(connect);
    controller.startRecording();
    [1, 2].forEach(connect);

    const target = {
      scope: 'demo',
      path: [{
        tag: 'input',
        count: 1,
        index: 0,
      }],
    };

    for (let i = 0; i < 8; i++) {
      receive[1]({
        type: 'action',
        action: {
          type: 'input',
          target,
          value: String(i).repeat(20_000),
        },
      });
      if (i < 7) {
        receive[2]({
          type: 'result',
          id: sent,
        });
      }
    }

    assert.equal(sent, 8);
    assert.equal(state.phase, 'finishing');
    assert.equal(state.recording, undefined);
    receive[2]({
      type: 'result',
      id: sent,
    });
    assert.equal(state.phase, undefined);
    assert.equal(recordingFrom(state).steps.length, 7);
    assert.ok(isRecording(state.recording, new Set([1, 2])));
  });

  test('慢面板等待确认时合并拖动积压，确认后按录制轨迹同步', (t) => {
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const receive: Receivers = {};
    const applied: SyncAction[] = [];
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      enabled: true,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1, 2], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive, (_, action) => applied.push(action));
    [1, 2].forEach(connect);
    controller.startRecording();
    [1, 2].forEach(connect);
    receive[1]({
      type: 'action',
      action: {
        ...action,
        type: 'mouse',
        event: 'mousedown',
        buttons: 1,
      },
    });
    for (let i = 1; i <= 400; i++) {
      now += 10;
      receive[1]({
        type: 'action',
        action: {
          type: 'drag',
          x: Math.abs(i - 201),
          y: 0,
        },
      });
    }

    receive[1]({
      type: 'action',
      action: {
        ...action,
        type: 'mouse',
        event: 'mouseup',
      },
    });
    controller.stopRecording();
    assert.equal(state.phase, 'finishing');
    for (let id = 1; id <= applied.length; id++) {
      receive[2]({
        type: 'result',
        id,
      });
    }

    assert.equal(state.phase, undefined);
    assert.equal(state.recordingError, undefined);
    assert.ok(applied.some(action => action.type === 'drag' && action.x === 0));
    assert.deepEqual(applied, recordingFrom(state).steps.map(step => step.action));
  });

  test('重新录制在首次拖动中达到上限时保留上一次可复现的录制', (t) => {
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: [{
        delay: 0,
        action,
      }],
    };
    const receive: Receivers = {};
    let state: InteractionState = {
      recordableIds: [],
      waiting: false,
      recording,
      enabled: false,
      primaryId: 1,
      failures: new Map(),
      pausedIds: [],
      revisions: {},
    };
    const controller = new InteractionController([1], state, () => {}, () => {}, (next) => {
      state = next;
    });

    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive);
    connect(1);
    controller.startRecording();
    connect(1);
    receive[1]({
      type: 'action',
      action: {
        ...action,
        type: 'mouse',
        event: 'mousedown',
        buttons: 1,
      },
    });
    const target = {
      scope: 'demo',
      path: [{
        tag: 'input',
        count: 1,
        index: 0,
      }],
    };

    for (let i = 0; i < 8 && state.phase; i++) {
      receive[1]({
        type: 'action',
        action: {
          type: 'input',
          target,
          value: 'x'.repeat(20_000),
        },
      });
    }

    assert.equal(state.phase, undefined);
    assert.match(state.recordingError!, /未录到完整操作/);
    assert.deepEqual(state.recording, recording);
  });
});
