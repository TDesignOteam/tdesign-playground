import { createRoot } from 'react-dom/client';

import { parseShare, shareFramework, shareHash } from '@app/modules/share';

import { App } from './App';

export function mountApp(container: HTMLElement) {
  const root = createRoot(container);
  let activeKey: string | undefined;

  async function openWorkspace() {
    const hash = shareHash(location.hash);
    const framework = shareFramework(location.search);
    const key = `${framework ?? 'invalid'}:${hash}`;
    if (key === activeKey) return;

    activeKey = key;

    const result = await parseShare(hash, framework);
    if (key === activeKey) root.render(<App key={key} initialFramework={framework ?? 'react'} {...result} />);
  }

  openWorkspace();
  addEventListener('hashchange', openWorkspace);
  addEventListener('popstate', openWorkspace);
}
