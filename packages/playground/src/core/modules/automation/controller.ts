import { isRecording, missingFiles, replayTargets } from '@playground/common/record';
import { createShareUrl } from '@playground/core/modules/share';
import { resolvedPanels, sharePanels, unchangedTargets } from '@playground/core/store/record';

import { resolveDemo } from './config';

import type { Environment } from '@playground/common/config';
import type { Recording } from '@playground/common/record';
import type { ShareSnapshot } from '@playground/core/modules/share';
import type { createWorkspaceStore } from '@playground/core/store/workspace';
import type { DemoConfig } from './config';

type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
type PlaygroundErrorCode =
  | 'BUSY'
  | 'COMPILE_FAILED'
  | 'INVALID_CONFIG'
  | 'INVALID_RECORDING'
  | 'MISSING_FILES'
  | 'PANEL_FAILED'
  | 'PANEL_TIMEOUT'
  | 'SHARE_FAILED';

interface Workspace {
  signal: AbortSignal;
  store: WorkspaceStore;
  compile: () => number | undefined;
  getSource: () => string;
}

declare global {
  interface Window {
    playground?: Automation['api'];
  }
}

class PlaygroundError extends Error {
  override readonly name = 'PlaygroundError';

  constructor(readonly code: PlaygroundErrorCode, message: string, options?: ErrorOptions) {
    // 跨执行环境传递异常时，调用方仍可从消息中识别错误码
    super(`[${code}] ${message}`, options);
  }
}

function panelFailure(error: unknown): never {
  if (error instanceof PlaygroundError) throw error;
  const message = error instanceof Error ? error.message : String(error);

  throw new PlaygroundError('PANEL_FAILED', message, { cause: error });
}

/**
 * 仅在本次编译产物对应的预览全部就绪后返回实际加载的版本
 */
async function waitForPanels(store: WorkspaceStore, requestId: number, signal: AbortSignal) {
  const { promise, reject, resolve } = Promise.withResolvers<string[]>();

  function check() {
    const { comparison, compilation, loaded, panels } = store.getState();
    // 编译期间保留上次预览，旧面板的失败状态不属于本次运行
    if (compilation.compiling) return;
    if (compilation.error) return reject(new PlaygroundError('COMPILE_FAILED', compilation.error));

    if (compilation.artifact?.id !== requestId) {
      return reject(new PlaygroundError('PANEL_FAILED', '运行已被替换'));
    }

    const failure = comparison.failures.values().next().value;
    if (failure === 'timeout') return reject(new PlaygroundError('PANEL_TIMEOUT', '等待预览超时'));
    if (failure === 'error') return reject(new PlaygroundError('PANEL_FAILED', '预览加载失败'));
    if (!panels.every(({ id }) => comparison.recordableIds.includes(id))) return;

    const versions = panels.map(({ id }) => loaded[id]?.version);
    if (versions.every(version => version !== undefined)) resolve(versions);
  }

  const unsubscribe = store.subscribe(check);
  const timer = setTimeout(() => reject(new PlaygroundError('PANEL_TIMEOUT', '等待预览超时')), 120_000);
  const cancel = () => reject(new PlaygroundError('PANEL_FAILED', '工作区已卸载'));
  signal.addEventListener('abort', cancel);
  try {
    check();
    return await promise;
  } finally {
    clearTimeout(timer);
    unsubscribe();
    signal.removeEventListener('abort', cancel);
  }
}

function validateRecording(recording: unknown, store: WorkspaceStore) {
  if (recording === undefined) throw new PlaygroundError('INVALID_RECORDING', '缺少录制');
  if (!isRecording(recording, new Set(store.getState().panels.map(panel => panel.id)))) {
    throw new PlaygroundError('INVALID_RECORDING', '录制无效');
  }

  if (missingFiles(recording)) throw new PlaygroundError('MISSING_FILES', '缺少复现文件');
  return recording;
}

function shareSnapshot(store: WorkspaceStore, source: string): ShareSnapshot {
  const { comparison, compilation, environment, initialSource, loaded, panels, review, themeMode } = store.getState();
  const { primaryId, recordableIds, recording, visualDiff } = comparison;
  const current = !compilation.error && compilation.artifact?.source === source;
  const versions = current ? resolvedPanels(panels, loaded, recordableIds, environment) : panels;

  if (recording) {
    const targets = replayTargets(recording, panels.map(panel => panel.id));
    // 未运行的分享页允许直接转发未修改的录制
    const pending = !compilation.artifact && !compilation.error;
    const ready = pending
      ? source === initialSource && unchangedTargets(store.getInitialState().panels, panels, targets)
      : current && targets.every(id => loaded[id] && recordableIds.includes(id));
    if (!ready) throw new PlaygroundError('SHARE_FAILED', '分享录制前请先运行当前示例');
  }
  return {
    framework: environment.framework,
    panels: recording ? sharePanels(versions, loaded, recording) : versions,
    primaryId,
    recording,
    review,
    source,
    syncEnabled: comparison.enabled,
    theme: themeMode,
    visualDiff,
  };
}

/**
 * 保持页面自动化接口稳定，将调用转交给当前挂载的工作区
 */
export class Automation {
  readonly api = {
    compare: async () => {
      const { store } = this.idle();
      this.running = true;
      try {
        return structuredClone(await store.getState().controls.compare().catch(panelFailure));
      } finally {
        this.running = false;
      }
    },

    load: async (config: DemoConfig) => {
      this.idle();
      const demo = resolveDemo(config, this.environments);
      if (!demo) throw new PlaygroundError('INVALID_CONFIG', '请检查框架、源码和面板依赖配置');

      this.open(demo.environment, demo.snapshot);
      return demo.snapshot.panels.map(panel => panel.id);
    },

    replay: async (recording: Recording) => {
      const { store } = this.idle();
      const { controls } = store.getState();
      await controls.replayCurrent(validateRecording(recording, store)).catch(panelFailure);
      controls.setEnabled(false);
    },

    run: async (play = false, compare = false) => {
      const { signal, store, compile } = this.idle();
      const { controls } = store.getState();
      // 工作台中的新录制不会覆盖分享链接中的原始操作
      const recording = play ? validateRecording(store.getInitialState().comparison.recording, store) : undefined;
      this.running = true;
      try {
        const id = compile();
        if (id === undefined) throw new PlaygroundError('BUSY', '正在编译');

        const versions = await waitForPanels(store, id, signal);
        if (recording) await controls.replayCurrent(recording).catch(panelFailure);
        if (compare) await controls.compare().catch(panelFailure);
        return versions;
      } finally {
        this.running = false;
      }
    },

    share: async () => {
      const { store, getSource } = this.idle();
      const snapshot = shareSnapshot(store, getSource());

      try {
        return await createShareUrl(snapshot, store.getState().environment, location.href);
      } catch (error) {
        throw new PlaygroundError('SHARE_FAILED', error instanceof Error ? error.message : String(error), { cause: error });
      }
    },

    startRecording: (id: number) => {
      const { store } = this.idle();

      try {
        store.getState().controls.startCapture(id);
      } catch (error) {
        panelFailure(error);
      }
    },

    stopRecording: async () => {
      const { store } = this.idle(true);
      return store.getState().controls.stopCapture().catch(panelFailure);
    },
  };

  private running = false;

  private workspace?: Workspace;

  constructor(
    private readonly environments: Environment[],
    private readonly open: (environment: Environment, snapshot: ShareSnapshot) => void,
  ) {}

  attach(workspace: Omit<Workspace, 'signal'>) {
    const controller = new AbortController();

    this.workspace = {
      ...workspace,
      signal: controller.signal,
    };
    window.playground = this.api;
    return () => {
      controller.abort();
      this.workspace = undefined;
      delete window.playground;
    };
  }

  private idle(stopping = false) {
    if (!this.workspace) throw new PlaygroundError('PANEL_FAILED', '工作区已卸载');

    const { comparison, compilation } = this.workspace.store.getState();
    const capturing = stopping && comparison.phase === 'recording';

    if (this.running || compilation.compiling || (comparison.phase && !capturing)) {
      throw new PlaygroundError('BUSY', '操作进行中');
    }
    return this.workspace;
  }
}
