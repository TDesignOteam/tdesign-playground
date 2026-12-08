import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { createBridge } from '../../common/bridge';
import { isPreviewMessage } from '../../common/protocol';
import { loadPreviewAssets, loadPreviewIcons } from '../services';
import { isPrPackage, sourceLabel } from '../utils';

import type { MessageBridge } from '../../common/bridge';
import type { Framework } from '../../common/framework';
import type { PreviewAssets, RunMessage, ThemeMessage } from '../../common/protocol';
import type { ThemeMode } from '../../common/theme';
import type { CompiledDemo } from '../../editor/types';

export interface PreviewOptions {
  blocked: boolean;
  connection: PreviewConnection;
  framework: Framework;
  previewId: number;
  refreshPrPackage: boolean;
  run: CompiledDemo | null;
  themeMode: ThemeMode;
  version: string;
  onPrPackageLoaded: (source: string) => void;
  onSettled: () => void;
}

export interface PreviewConnection {
  attach: (previewId: number, bridge: MessageBridge) => () => void;
  previewFailed: (previewId: number) => void;
}

type PreviewStatus = 'loading' | 'ready' | 'error' | 'timeout';

export function usePreview({ blocked, version, refreshPrPackage, previewId, themeMode, run, onPrPackageLoaded, onSettled, connection, framework }: PreviewOptions) {
  const frame = useRef<HTMLIFrameElement>(null);
  const sent = useRef(false);
  const disconnectSync = useRef<() => void>();

  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [assets, setAssets] = useState<PreviewAssets | null>(null);
  const [icons, setIcons] = useState<string>();
  const [error, setError] = useState('');

  const label = sourceLabel(version, framework);

  useLayoutEffect(() => {
    if (frame.current) frame.current.inert = blocked;
  }, [assets, blocked]);

  function loadPreview() {
    const target = frame.current?.contentWindow;
    if (!run || !assets || !target || sent.current) return;
    sent.current = true;
    const message: RunMessage = {
      channel: 'tdesign-run',
      ...assets,
      framework,
      javascript: run.javascript,
      themeMode,
      ...(run.css === undefined ? {} : { demoCss: run.css }),
      ...(icons === undefined ? {} : { icons }),
    };
    const channel = new MessageChannel();
    disconnectSync.current = connection.attach(previewId, createBridge(channel.port1));
    target.postMessage(message, '*', [channel.port2]);
  }

  useLayoutEffect(() => {
    if (status !== 'loading') onSettled();
  }, [onSettled, status]);

  useLayoutEffect(() => {
    if (!sent.current) return;
    const message: ThemeMessage = { channel: 'tdesign-theme', themeMode };
    frame.current?.contentWindow?.postMessage(message, '*');
  }, [themeMode]);

  useLayoutEffect(() => {
    if (!run) return;

    function receive(event: MessageEvent<unknown>) {
      if (event.source !== frame.current?.contentWindow || event.origin !== 'null') return;
      const message = event.data;
      if (!isPreviewMessage(message)) return;

      if (message.type === 'mounted') {
        setStatus('ready');
      } else {
        setError(message.data);
        setStatus('error');
        connection.previewFailed(previewId);
      }
    }

    window.addEventListener('message', receive);
    return () => {
      disconnectSync.current?.();
      window.removeEventListener('message', receive);
    };
  }, [run, previewId, connection]);

  useEffect(() => {
    if (!run) return;
    const controller = new AbortController();
    Promise.all([
      loadPreviewAssets(framework, version, refreshPrPackage),
      loadPreviewIcons(framework, run.dependencies),
    ]).then(([loaded, loadedIcons]) => {
      if (controller.signal.aborted) return;
      setIcons(loadedIcons);
      setAssets(loaded);
      if (isPrPackage(version, framework)) onPrPackageLoaded(version);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setError(`无法加载 ${label}。可点击「重新加载」重试。\n${message}`);
      setStatus('error');
      connection.previewFailed(previewId);
    });
    return () => controller.abort();
  }, [run, framework, version, label, refreshPrPackage, onPrPackageLoaded, previewId, connection]);

  useEffect(() => {
    if (!assets || status !== 'loading') return;
    const timeout = window.setTimeout(() => {
      setStatus(current => current === 'loading' ? 'timeout' : current);
    }, 10_000);
    return () => window.clearTimeout(timeout);
  }, [assets, status]);

  return { frame, assets, status, error, label, loadPreview };
}
