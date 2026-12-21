import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useProject } from '@app/project';
import { pinPanel } from '@app/store/recording';
import { useWorkspacePreview } from '@app/store/workspace';
import { MessageBridge } from '@common/bridge';
import { parseExtension, resolveExtensions } from '@common/extensions';
import { isPreviewMessage } from '@common/protocol';

import { loadPreviewAssets, loadPreviewIcons } from '../../services';
import { formatPkgLabel } from '../../utils';

import type { PreviewAssets, RunMessage, ThemeMessage } from '@common/protocol';

export interface PreviewOptions {
  blocked: boolean;
  previewId: number;
  version: string;
}

type PreviewStatus = 'loading' | 'ready' | 'error' | 'timeout';

export function usePreview({ blocked, previewId, version }: PreviewOptions) {
  const { storagePrefix } = useProject();
  const { catalogError, artifact, panel: selectedPanel, compiling, controls, environment, themeMode, builtin, setLoaded, playbackPanel } = useWorkspacePreview(previewId);

  // 每次复现会重新挂载目标预览。固定本次挂载使用的版本，避免复现结束后重新加载。
  const [panel] = useState(() => playbackPanel ?? { ...selectedPanel, id: previewId, version });
  const frame = useRef<HTMLIFrameElement>(null);
  const sent = useRef(false);
  const phase = useRef<'loading' | 'mounted' | 'failed'>('loading');
  const detach = useRef<() => void>();

  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [assets, setAssets] = useState<PreviewAssets | null>(null);
  const [icons, setIcons] = useState<string>();
  const [error, setError] = useState('');

  const versionError = version === 'latest' ? catalogError : null;
  const label = formatPkgLabel(version, environment);

  useLayoutEffect(() => {
    if (frame.current) frame.current.inert = blocked;
  }, [assets, blocked]);

  useLayoutEffect(() => {
    if (!sent.current) return;

    const message: ThemeMessage = { channel: 'playground-theme', themeMode };
    frame.current?.contentWindow?.postMessage(message, '*');
  }, [themeMode]);

  useLayoutEffect(() => {
    if (!artifact) return;
    if (versionError) return controls.previewFailed(previewId);

    controls.previewLoading(previewId);
    if (version === 'latest') return;

    function receive(event: MessageEvent<unknown>) {
      // 只接受当前预览 iframe 的消息，沙箱文档上报的源是不透明源
      if (event.source !== frame.current?.contentWindow || event.origin !== 'null') return;

      const message = event.data;
      if (phase.current === 'failed' || !isPreviewMessage(message)) return;

      if (message.type === 'mounted') {
        phase.current = 'mounted';
        setStatus('ready');
      } else {
        phase.current = 'failed';
        setError(message.data);
        setStatus('error');
        controls.previewFailed(previewId);
      }
    }

    addEventListener('message', receive);
    return () => {
      detach.current?.();
      removeEventListener('message', receive);
    };
  }, [artifact, previewId, controls, version, versionError]);

  useEffect(() => {
    if (!artifact || panel.version === 'latest') return;

    const { selected, missing } = resolveExtensions(panel.extensions ?? [], artifact.dependencies, environment);

    if (missing) {
      phase.current = 'failed';
      setError('未选择依赖 ' + missing + '，请在当前面板的版本列表中导入并选中。');
      setStatus('error');
      controls.previewFailed(previewId);
      return;
    }

    const { refreshId } = artifact;
    const controller = new AbortController();

    async function load(dependencies: string[]) {
      const customIcons = selected.some(item => item.name === environment.icons?.name);
      const [base, loadedIcons] = await Promise.all([
        loadPreviewAssets(environment, panel.version, refreshId, storagePrefix),
        customIcons ? undefined : loadPreviewIcons(environment, dependencies, panel.iconVersion),
      ]);

      controller.signal.throwIfAborted();
      if (!selected.length) return { loaded: base, loadedIcons, resolved: undefined };

      const { loadExtensions } = await import('../../services/extensions');
      const { loaded, resolved } = await loadExtensions(selected, environment, base, refreshId, controller.signal);
      return { loaded, loadedIcons, resolved };
    }

    load(artifact.dependencies).then(({ loaded, loadedIcons, resolved }) => {
      if (controller.signal.aborted) return;

      // 未导入的动态依赖没有参与运行，不应写入录制快照。
      const extensions = panel.extensions?.filter(source => resolved?.has(source) || !parseExtension(source, environment)?.mutable);
      setLoaded({ ...pinPanel({ ...panel, extensions }, loaded.pkgCommit, resolved), iconVersion: loadedIcons?.version }, version);
      setIcons(loadedIcons?.script);
      setAssets(loaded);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;

      phase.current = 'failed';
      const message = error instanceof Error ? error.message : String(error);
      setError('当前面板加载失败，请检查依赖版本或重新运行。\n' + message);
      setStatus('error');
      controls.previewFailed(previewId);
    });
    return () => controller.abort();
  }, [artifact, panel, version, environment, storagePrefix, previewId, controls, setLoaded]);

  useEffect(() => {
    if (!assets || status !== 'loading') return;

    // 资源已加载但预览未回报挂载时，标记为超时
    const timeout = setTimeout(() => {
      if (phase.current !== 'loading') return;

      phase.current = 'failed';
      setStatus('timeout');
      controls.previewFailed(previewId);
    }, 10_000);
    return () => clearTimeout(timeout);
  }, [assets, status, controls, previewId]);

  function runPreview() {
    const target = frame.current?.contentWindow;
    if (!artifact || !assets || !target || phase.current === 'failed') return;

    // 同一个预览只允许首次加载，文档被替换时撤销通道并卸载 iframe。
    if (sent.current) {
      phase.current = 'failed';
      detach.current?.();
      detach.current = undefined;
      setError('预览页面发生跳转，已停止运行。');
      setStatus('error');
      controls.previewFailed(previewId);
      return;
    }

    sent.current = true;
    const message: RunMessage = {
      channel: 'playground-run',
      ...assets,
      framework: environment.framework,
      javascript: artifact.javascript,
      themeMode,
      ...(artifact.css === undefined ? {} : { css: artifact.css }),
      ...(icons === undefined ? {} : { icons }),
    };
    // 把同步通道的一端交给预览，另一端留在父页面
    const channel = new MessageChannel();
    detach.current = controls.attach(previewId, new MessageBridge(channel.port1));
    target.postMessage(message, '*', [channel.port2]);
  }

  return {
    catalogError: versionError,
    assets,
    compiling,
    error,
    frame,
    environment,
    builtin,
    themeMode,
    hasCompiled: Boolean(artifact),
    label,
    status,
    runPreview,
  };
}
