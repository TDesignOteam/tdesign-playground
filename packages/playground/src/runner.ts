import { MessageBridge } from './common/bridge';
import { resolveExtensions } from './common/extensions';
import { isVue27, RUNTIMES } from './common/framework';
import { isPreviewEvent, isSyncEvent } from './common/protocol';
import { isRecording, Recorder, replayTargets } from './common/recording';
import { Playback } from './main/modules/comparison/controllers/playback';
import { loadPreviewAssets, loadPreviewIcons } from './main/modules/preview/services';
import { runMessage } from './main/modules/preview/services/message';
import { parsePkg } from './main/modules/preview/utils';
import { parseShare } from './main/modules/share';

import type { PlaygroundConfig } from './common/config';
import type { RunMessage, SyncAction } from './common/protocol';
import type { Recording } from './common/recording';
import type { CompileRequest, CompileResult } from './main/modules/editor/compiler/types';

type Project = Pick<PlaygroundConfig, 'environments' | 'storagePrefix'>;

async function compile(request: CompileRequest) {
  const worker = new Worker(new URL('./main/modules/editor/compiler/worker.ts', import.meta.url), { type: 'module' });

  try {
    const result = await new Promise<CompileResult>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<CompileResult>) => resolve(data);
      worker.onerror = () => reject(new Error('PLAYGROUND_COMPILE: 编译器加载失败'));
      worker.postMessage(request);
    });
    if ('error' in result) throw new Error('PLAYGROUND_COMPILE: ' + result.error);
    return result;
  } finally {
    worker.terminate();
  }
}

async function prepare(hash: string, project: Project) {
  const share = await parseShare(hash, project.environments);
  if ('error' in share) throw new Error('PLAYGROUND_IMPORT: ' + share.error);
  const { environment, snapshot } = share;
  const { framework, panels, recording, review, source } = snapshot;

  if (share.warning || !review || panels.length !== 2 || snapshot.syncEnabled) {
    throw new Error('PLAYGROUND_IMPORT: 需要独立双版本面板');
  }

  const commits = [review.baseSha, review.headSha];
  const artifact = compile({
    framework,
    id: 1,
    refreshId: 0,
    source,
  });
  const signal = AbortSignal.timeout(45000);
  const messages = await Promise.all(panels.map(async (panel, i): Promise<RunMessage> => {
    const pkg = parsePkg(panel.version, environment);

    if (!pkg || pkg.repo !== review.repo || pkg.ref !== commits[i] || pkg.ref.length !== 40 || panel.extensions?.length) {
      throw new Error('PLAYGROUND_VERSION: 需要固定仓库和完整 SHA');
    }

    const [artifactResult, assets] = await Promise.all([artifact, loadPreviewAssets(environment, panel.version, panel.runtimeVersion, 0, project.storagePrefix, signal)]);
    const vue27 = framework === 'vue' && isVue27(panel.runtimeVersion ?? RUNTIMES.vue.version);
    const demo = vue27 ? artifactResult.vue27 : artifactResult;
    const error = vue27 ? artifactResult.vue27Error : artifactResult.vue26Error;
    if (error || !demo) throw new Error('PLAYGROUND_COMPILE: ' + (error ?? '编译结果为空'));
    if (assets.pkgCommit !== pkg.ref) throw new Error('PLAYGROUND_VERSION: 实际加载提交不匹配');
    if (resolveExtensions([], demo.dependencies, environment).missing) {
      throw new Error('PLAYGROUND_IMPORT: 缺少预览依赖');
    }

    const icons = await loadPreviewIcons(environment, demo.dependencies, panel.iconVersion, 0, signal);
    return runMessage(framework, demo, assets, snapshot.theme, icons?.script);
  }));

  return {
    ids: panels.map(panel => panel.id),
    messages,
    recording,
  };
}

function mount(message: RunMessage) {
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.src = './preview.html';
  // 与 Agent 1536 × 960 视口下的双面板内容区一致。
  frame.width = '538';
  frame.height = '639';
  const { port1, port2 } = new MessageChannel();
  const bridge = new MessageBridge(port1);

  return new Promise<MessageBridge>((resolve, reject) => {
    frame.onload = () => {
      frame.onload = null;
      frame.contentWindow?.postMessage(message, '*', [port2]);
    };

    const stop = bridge.subscribe((data) => {
      if (!isPreviewEvent(data)) return;

      stop();
      if (data.type === 'error') return reject(new Error('PLAYGROUND_DEMO: 面板运行异常'));

      resolve(bridge);
    });

    document.body.append(frame);
  });
}

function apply(bridge: MessageBridge, action: SyncAction, id: number) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error('PLAYGROUND_SYNC: 等待操作确认超时'));
    }, 6000);
    const stop = bridge.subscribe((event) => {
      if (!isSyncEvent(event) || event.type !== 'result' || event.id !== id) return;

      clearTimeout(timer);
      stop();
      if (event.error) return reject(new Error('PLAYGROUND_SYNC: 操作回放失败'));

      resolve();
    });

    bridge.send({
      action,
      id,
      type: 'apply',
    });
  });
}

export function createRunner(project: Project) {
  let prepared: Awaited<ReturnType<typeof prepare>> | undefined;
  let sourceHash: string | undefined;
  const panels = new Map<number, MessageBridge>();
  let capture: (() => Recording) | undefined;
  let playing = false;

  function startRecording(primaryId: number) {
    const panel = panels.get(primaryId);
    if (!panel || capture || playing) throw new Error('PLAYGROUND_SYNC: 面板无法录制');

    const recorder = new Recorder(performance.now());
    let failed = false;
    const stop = panel.subscribe((event) => {
      if (!isSyncEvent(event)) return;

      if (event.type === 'action') recorder.append(event.action, performance.now());
      if (event.type === 'sync-error') failed = true;
    });

    panel.send({
      enabled: true,
      playback: 'idle',
      primary: true,
      type: 'sync',
    });
    capture = () => {
      panel.send({
        enabled: false,
        playback: 'idle',
        primary: false,
        type: 'sync',
      });
      stop();
      const recording = {
        enabled: true,
        primaryId,
        steps: recorder.finish(),
      };

      if (failed || recorder.limitReached || !isRecording(recording, new Set(panels.keys()))) {
        throw new Error('PLAYGROUND_SYNC: 未取得完整操作');
      }
      return recording;
    };
  }

  async function stopRecording() {
    if (!capture) throw new Error('PLAYGROUND_SYNC: 录制未开始');
    const finish = capture;
    // 等待最后一次点击引发的渲染和跨面板消息送达，再取消订阅。
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (capture !== finish) throw new Error('PLAYGROUND_SYNC: 录制已结束');
    capture = undefined;
    return finish();
  }

  async function replay(recording: Recording) {
    if (playing || capture || !isRecording(recording, new Set(panels.keys()))) {
      throw new Error('PLAYGROUND_SYNC: 无法回放操作');
    }

    playing = true;
    const ids = replayTargets(recording, panels.keys());

    for (const id of ids) {
      panels.get(id)!.send({
        enabled: true,
        playback: 'playing',
        primary: false,
        type: 'sync',
      });
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const playback = new Playback(recording, ids, (action, targets) => {
          Promise.all(targets.map(id => apply(panels.get(id)!, action, playback.stepNumber))).then(() => playback.next(), (error) => {
            playback.stop();
            reject(error);
          });
        }, (targets, x, y) => {
          for (const id of targets) {
            panels.get(id)!.send({
              type: 'pointer',
              x,
              y,
            });
          }
        }, resolve);

        playback.start();
      });
    } finally {
      playing = false;
      for (const id of ids) {
        panels.get(id)!.send({
          enabled: false,
          playback: 'completed',
          primary: false,
          type: 'sync',
        });
      }
    }
  }

  async function mountProject(hash: string) {
    if (sourceHash !== undefined && sourceHash !== hash) {
      throw new Error('PLAYGROUND_IMPORT: 分享已更换');
    }

    if (playing || capture) throw new Error('PLAYGROUND_SYNC: 操作中禁止重建面板');
    sourceHash = hash;
    prepared ??= await prepare(hash, project);
    const { ids, messages, recording } = prepared;

    for (const panel of panels.values()) {
      panel.close();
    }

    panels.clear();
    document.body.replaceChildren();
    const frames = await Promise.all(messages.map(mount));
    frames.forEach((bridge, i) => panels.set(ids[i], bridge));
    if (recording) await replay(recording);
    return messages.map(message => message.pkgCommit);
  }

  return Object.assign(mountProject, {
    replay,
    startRecording,
    stopRecording,
  });
}
