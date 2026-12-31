import { useContext, useEffect, useEffectEvent } from 'react';

import { isRecording, missingFiles } from '@playground/common/record';
import { WorkspaceContext } from '@playground/core/store/workspace';

import type { Recording } from '@playground/common/record';
import type { createWorkspaceStore } from '@playground/core/store/workspace';
import type { useWorkspaceSource } from './useWorkspaceSource';

type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
type PlaygroundErrorCode =
  | 'BUSY'
  | 'COMPILE_FAILED'
  | 'INVALID_RECORDING'
  | 'MISSING_FILES'
  | 'PANEL_FAILED'
  | 'PANEL_TIMEOUT';

declare global {
  interface Window {
    playground?: {
      replay: (recording: Recording) => Promise<void>;
      run: (play?: boolean, compare?: boolean) => Promise<string[]>;
      startRecording: (id: number) => void;
      stopRecording: () => Promise<Recording>;
    };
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

export function useAutomation(source: ReturnType<typeof useWorkspaceSource>, shared: boolean) {
  const store = useContext(WorkspaceContext);
  const compile = useEffectEvent(() => source.run());

  useEffect(() => {
    if (!store || !shared || new URLSearchParams(location.search).get('automation') !== '1') return;

    const { getState } = store;
    const { controls } = getState();
    // 导入的录制独立于工作台当前录制，重复运行仍使用链接中的原始操作
    const imported = store.getInitialState().comparison.recording;
    const controller = new AbortController();
    let running = false;

    function checkIdle() {
      const { comparison, compilation } = getState();

      if (running || comparison.phase || compilation.compiling) {
        throw new PlaygroundError('BUSY', '操作进行中');
      }
    }

    function validate(recording: unknown) {
      if (recording === undefined) throw new PlaygroundError('INVALID_RECORDING', '缺少录制');
      if (!isRecording(recording, new Set(getState().panels.map(panel => panel.id)))) {
        throw new PlaygroundError('INVALID_RECORDING', '录制无效');
      }

      if (missingFiles(recording)) throw new PlaygroundError('MISSING_FILES', '缺少复现文件');
      return recording;
    }

    window.playground = {
      async replay(recording) {
        checkIdle();
        await controls.replayCurrent(validate(recording)).catch(panelFailure);
        controls.setEnabled(false);
      },

      async run(play = false, compare = false) {
        checkIdle();
        const recording = play ? validate(imported) : undefined;
        running = true;
        try {
          const id = compile();
          if (id === undefined) throw new PlaygroundError('BUSY', '正在编译');

          const versions = await waitForPanels(store, id, controller.signal);
          if (recording) await controls.replayCurrent(recording).catch(panelFailure);
          if (compare) await controls.compare().catch(panelFailure);
          return versions;
        } finally {
          running = false;
        }
      },

      startRecording(id) {
        checkIdle();
        try {
          controls.startCapture(id);
        } catch (error) {
          panelFailure(error);
        }
      },

      async stopRecording() {
        if (getState().comparison.phase !== 'recording') checkIdle();
        return controls.stopCapture().catch(panelFailure);
      },
    };
    return () => {
      controller.abort();
      delete window.playground;
    };
  }, [shared, store]);
}
