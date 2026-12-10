import { createRoot } from 'react-dom/client';

import { App } from './App';
import { parseShare, shareFramework, shareHash } from './modules/share';

export function mountApp(container: HTMLElement) {
  const root = createRoot(container);
  let activeKey: string | undefined;

  async function openWorkspace() {
    const hash = shareHash(window.location.hash);
    const framework = shareFramework(window.location.search);
    const key = `${framework ?? 'invalid'}:${hash}`;
    if (key === activeKey) return;
    activeKey = key;

    const result = await parseShare(hash, framework);
    if (key === activeKey) root.render(<App key={key} initialFramework={framework ?? 'react'} {...result} />);
  }

  openWorkspace();
  window.addEventListener('hashchange', openWorkspace);
  window.addEventListener('popstate', openWorkspace);
}
