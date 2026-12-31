import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { MessageBridge } from '@playground/common/bridge';
import { parseExtension, resolveExtensions } from '@playground/common/extensions';
import { isVue27, RUNTIMES } from '@playground/common/framework';
import { isPreviewEvent, MAX_ERROR_LENGTH, PREVIEW_RESPONSE_TIMEOUT } from '@playground/common/protocol';
import { usePlayground } from '@playground/core/context';
import { pinPanel } from '@playground/core/store/record';
import { useWorkspacePreview } from '@playground/core/store/workspace';

import { loadPreviewAssets, loadPreviewIcons } from '../../services';
import { formatPkgLabel } from '../../utils';

import type { PreviewAssets, RunMessage, ThemeMessage } from '@playground/common/protocol';

export interface PreviewOptions {
  blocked: boolean;
  previewId: number;
  version: string;
}

type PreviewStatus = 'loading' | 'ready' | 'error' | 'timeout';

/**
 * 监测已挂载预览的响应状态，返回停止监测的清理函数
 */
function monitorPreview(bridge: MessageBridge, onStall: (stalled: boolean) => void) {
  let timer: ReturnType<typeof setTimeout>;
  let state: 'idle' | 'pending' | 'stalled' = 'idle';

  function ping() {
    state = 'pending';
    bridge.send('ping');
    timer = setTimeout(() => {
      // 多个面板可能共用渲染线程，超时后保留恢复机会，由用户决定是否停止
      state = 'stalled';
      onStall(true);
    }, PREVIEW_RESPONSE_TIMEOUT);
  }

  function schedule() {
    clearTimeout(timer);
    if (state === 'stalled') onStall(false);

    state = 'idle';
    if (!document.hidden) timer = setTimeout(ping, 1000);
  }

  const unsubscribe = bridge.subscribe((message) => {
    if (state !== 'idle' && message === 'pong') schedule();
  });

  document.addEventListener('visibilitychange', schedule);
  schedule();

  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
    unsubscribe();
  };
}

export function usePreview({ blocked, previewId, version }: PreviewOptions) {
  const { storagePrefix } = usePlayground();
  const {
    artifact,
    catalogError,
    compiling,
    controls,
    environment,
    panel: selectedPanel,
    playbackPanel,
    themeMode,
    setLoaded,
  } = useWorkspacePreview(previewId);
  const label = formatPkgLabel(version, environment);

  const versionError = version === 'latest' ? catalogError : null;

  const [assets, setAssets] = useState<PreviewAssets | null>(null);
  const [icons, setIcons] = useState<string>();

  const [error, setError] = useState('');
  const [stalled, setStalled] = useState(false);
  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [warning, setWarning] = useState('');

  // 复现时固定本次挂载使用的版本，避免结束后重新加载
  const [panel] = useState(() => playbackPanel ?? {
    ...selectedPanel,
    id: previewId,
    version,
  });
  const vue27 = environment.framework === 'vue' && isVue27(panel.runtimeVersion ?? RUNTIMES.vue.version);
  const compiled = vue27 ? artifact?.vue27 : artifact;

  const detach = useRef<(() => void) | undefined>(undefined);
  const frame = useRef<HTMLIFrameElement>(null);
  const phase = useRef<'loading' | 'ready' | 'failed'>('loading');
  const sent = useRef(false);

  const fail = useCallback((message?: string) => {
    if (phase.current === 'failed') return;

    phase.current = 'failed';
    detach.current?.();
    detach.current = undefined;
    if (message) setError(message.slice(0, MAX_ERROR_LENGTH));
    const reason = message ? 'error' : 'timeout';
    setStatus(reason);
    controls.previewFailed(previewId, reason);
  }, [controls, previewId]);

  useLayoutEffect(() => {
    if (frame.current) frame.current.inert = blocked;
  }, [assets, blocked]);

  useLayoutEffect(() => {
    if (!sent.current) return;

    const message: ThemeMessage = {
      channel: 'playground-theme',
      themeMode,
    };

    frame.current?.contentWindow?.postMessage(message, '*');
  }, [themeMode]);

  useLayoutEffect(() => {
    if (!artifact) return;
    if (versionError) return controls.previewFailed(previewId, 'error');

    controls.previewLoading(previewId);
    return () => detach.current?.();
  }, [artifact, previewId, controls, version, versionError]);

  useEffect(() => {
    if (!artifact || panel.version === 'latest') return;

    const compileError = vue27 ? artifact.vue27Error : artifact.vue26Error;
    if (compileError) return fail(compileError);
    if (!compiled) return fail('缺少当前 Vue 运行时的编译产物，请刷新页面后重试。');

    const { missing, selected } = resolveExtensions(panel.extensions ?? [], compiled.dependencies, environment);
    if (missing) return fail('缺失依赖 ' + missing + '，请在当前面板的版本列表中导入并选中。');

    const { refreshId } = artifact;
    const controller = new AbortController();

    async function load(dependencies: string[]) {
      const customIcons = selected.some(item => item.name === environment.icons?.name);
      const [base, loadedIcons] = await Promise.all([
        loadPreviewAssets(environment, panel.version, panel.runtimeVersion, refreshId, storagePrefix, controller.signal),
        customIcons ? undefined : loadPreviewIcons(environment, dependencies, panel.iconVersion, refreshId, controller.signal),
      ]);

      controller.signal.throwIfAborted();
      if (!selected.length) {
        return {
          loaded: base,
          loadedIcons,
          resolved: undefined,
        };
      }

      const { loadExtensions } = await import('../../services/extensions');
      const { loaded, resolved } = await loadExtensions(selected, environment, base, refreshId, controller.signal);

      return {
        loaded,
        loadedIcons,
        resolved,
      };
    }

    load(compiled.dependencies).then(({ loaded, loadedIcons, resolved }) => {
      if (controller.signal.aborted) return;

      // 未导入的动态依赖没有参与运行，不应写入录制快照
      const extensions = panel.extensions?.filter(source => resolved?.has(source) || !parseExtension(source, environment)?.mutable);

      setLoaded({
        ...pinPanel({
          ...panel,
          extensions,
        }, loaded.pkgCommit, resolved),
        iconVersion: loadedIcons?.version,
      });
      setIcons(loadedIcons?.script);
      setAssets(loaded);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;

      controller.abort();
      const message = error instanceof Error ? error.message : String(error);
      fail('当前面板加载失败，请检查依赖版本或重新运行。\n' + message);
    });
    return () => controller.abort();
  }, [artifact, compiled, vue27, panel, environment, storagePrefix, fail, setLoaded]);

  useEffect(() => {
    if (!assets || status !== 'loading') return;

    // 资源已加载但预览未回报挂载时，标记为超时
    const timeout = setTimeout(() => {
      if (phase.current === 'loading') fail();
    }, 10_000);
    return () => clearTimeout(timeout);
  }, [assets, status, fail]);

  function runPreview() {
    const target = frame.current?.contentWindow;
    if (!compiled || !assets || !target || phase.current === 'failed') return;
    // 同一个预览只允许首次加载，文档被替换时撤销通道并卸载 iframe
    if (sent.current) return fail('预览页面发生跳转，已停止运行。');

    sent.current = true;
    const message: RunMessage = {
      channel: 'playground-run',
      ...assets,
      framework: environment.framework,
      javascript: compiled.javascript,
      themeMode,
      ...(compiled.css === undefined ? {} : { css: compiled.css }),
      ...(icons === undefined ? {} : { icons }),
    };
    // 生命周期与交互消息共用当前面板的私有端口，不接受全局窗口上报
    const channel = new MessageChannel();
    const bridge = new MessageBridge(channel.port1);
    const disconnect = controls.attach(previewId, bridge);
    let stopMonitor: (() => void) | undefined;

    detach.current = () => {
      stopMonitor?.();
      disconnect();
    };

    bridge.subscribe((event) => {
      if (phase.current === 'failed' || !isPreviewEvent(event)) return;

      if (event.type === 'warning') {
        setWarning(event.data);
        return;
      }

      if (event.type === 'ready') {
        if (phase.current !== 'loading') return;

        phase.current = 'ready';
        stopMonitor = monitorPreview(bridge, setStalled);
        setStatus('ready');
        return;
      }

      fail(event.data || '预览运行失败。');
    });
    target.postMessage(message, '*', [channel.port2]);
  }

  return {
    assets,
    catalogError: versionError,
    compiling,
    error,
    frame,
    hasCompiled: Boolean(artifact),
    label,
    packageName: environment.packageName,
    stalled: stalled && status === 'ready',
    status,
    warning,
    dismissWarning: () => setWarning(''),
    runPreview,
    stopPreview: () => fail('已停止此面板的预览，点击 “重新运行” 即可恢复。'),
  };
}
