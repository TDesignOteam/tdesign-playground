import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useWorkspacePreview } from '@app/store/workspace';
import { MessageBridge } from '@common/bridge';
import { isPreviewMessage } from '@common/protocol';

import { loadPreviewAssets, loadPreviewIcons } from '../../services';
import { formatPkgLabel, isPkg } from '../../utils';

import type { PreviewAssets, RunMessage, ThemeMessage } from '@common/protocol';

export interface PreviewOptions {
  blocked: boolean;
  previewId: number;
  refreshPkg: boolean;
  version: string;
}

type PreviewStatus = 'loading' | 'ready' | 'error' | 'timeout';

export function usePreview({ blocked, previewId, refreshPkg, version }: PreviewOptions) {
  const { artifact, compiling, controls, framework, themeMode, addPkg, builtin } = useWorkspacePreview();

  const frame = useRef<HTMLIFrameElement>(null);
  const sent = useRef(false);
  const phase = useRef<'loading' | 'mounted' | 'failed'>('loading');
  const detach = useRef<() => void>();

  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [assets, setAssets] = useState<PreviewAssets | null>(null);
  const [icons, setIcons] = useState<string>();
  const [error, setError] = useState('');

  const label = formatPkgLabel(version, framework);

  useLayoutEffect(() => {
    if (frame.current) frame.current.inert = blocked;
  }, [assets, blocked]);

  useLayoutEffect(() => {
    if (!sent.current) return;

    const message: ThemeMessage = { channel: 'tdesign-theme', themeMode };
    frame.current?.contentWindow?.postMessage(message, '*');
  }, [themeMode]);

  useLayoutEffect(() => {
    if (!artifact) return;

    controls.previewLoading(previewId);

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
  }, [artifact, previewId, controls]);

  useEffect(() => {
    if (!artifact) return;

    const controller = new AbortController();

    Promise.all([
      loadPreviewAssets(framework, version, refreshPkg),
      loadPreviewIcons(framework, artifact.dependencies),
    ]).then(([loaded, loadedIcons]) => {
      if (controller.signal.aborted) return;

      setIcons(loadedIcons);
      setAssets(loaded);
      if (isPkg(version, framework)) addPkg(version);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;

      phase.current = 'failed';
      const message = error instanceof Error ? error.message : String(error);
      setError(`无法加载 ${label}。请点击右上角的 “重新运行” 重试。\n${message}`);
      setStatus('error');
      controls.previewFailed(previewId);
    });
    return () => controller.abort();
  }, [artifact, framework, version, label, refreshPkg, addPkg, previewId, controls]);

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
      channel: 'tdesign-run',
      ...assets,
      framework,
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
    assets,
    compiling,
    error,
    frame,
    framework,
    builtin,
    themeMode,
    hasCompiled: Boolean(artifact),
    label,
    status,
    runPreview,
  };
}
