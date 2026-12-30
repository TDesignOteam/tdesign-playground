import { useContext, useEffect, useRef } from 'react';

import { isRecording } from '@playground/common/record';
import { WorkspaceContext } from '@playground/core/store/workspace';

import type { Recording } from '@playground/common/record';
import type { useWorkspaceSource } from './useWorkspaceSource';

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

export function useAutomation(source: ReturnType<typeof useWorkspaceSource>, shared: boolean) {
  const target = useRef(0);
  const store = useContext(WorkspaceContext);

  useEffect(() => {
    if (!store || !shared || new URLSearchParams(location.search).get('automation') !== '1') return;

    const { getState } = store;
    const { controls } = getState();

    async function ready(compare = false) {
      const deadline = performance.now() + 60000;

      while (performance.now() < deadline) {
        const { comparison, compilation, loaded, panels } = getState();
        if (compilation.error) throw Error('PLAYGROUND_COMPILE: ' + compilation.error);
        if (comparison.recordingError || comparison.failedIds.length) {
          throw Error('PLAYGROUND_PANEL: ' + (comparison.recordingError || '预览加载失败'));
        }

        if (compare && comparison.visualStatus === 'timeout') {
          throw Error('PLAYGROUND_PANEL: 画面对比超时');
        }

        if ((!compare || comparison.visualResult) && !compilation.compiling && compilation.artifact && !comparison.phase && panels.every(({ id }) => comparison.recordableIds.includes(id))) {
          const versions = panels.map(({ id }) => loaded[id]?.version);
          if (versions.every(version => version !== undefined)) return versions;
        }

        await new Promise(resolve => setTimeout(resolve, 50));
      }

      throw Error('PLAYGROUND_PANEL: 等待预览超时');
    }

    window.playground = {
      async replay(recording) {
        if (!isRecording(recording, new Set(getState().panels.map(panel => panel.id)))) {
          throw Error('录制无效');
        }

        controls.interactCurrent(recording);
        await ready();
        controls.setEnabled(false);
      },

      run(play = false, compare = false) {
        if (compare) controls.setVisualDiff(true);
        if (play) {
          if (!getState().comparison.recording) throw Error('PLAYGROUND_IMPORT: 缺少录制');
          source.compileForReplay();
          controls.playRecording();
        } else {
          controls.clearRecording();
          source.run();
        }
        return ready(compare);
      },

      startRecording(id) {
        if (!getState().comparison.recordableIds.includes(id)) throw Error('面板未就绪');
        controls.clearRecording();
        target.current = id;
        controls.setEnabled(false);
        controls.interactCurrent();
      },

      async stopRecording() {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        controls.stopRecording();
        const { recording, recordingError } = getState().comparison;
        if (recordingError) throw Error(recordingError);
        const steps = recording?.steps.filter(step => step.panelId === target.current).map(({ action, delay }) => ({
          action,
          delay,
        }));
        if (!steps?.length) throw Error('未录制到操作');
        return {
          enabled: true,
          primaryId: target.current,
          steps,
        };
      },
    };
    return () => {
      delete window.playground;
    };
  }, [shared, source, store]);
}
