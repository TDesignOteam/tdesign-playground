import 'tdesign-react/es/style/index.css';
import 'virtual:uno.css';
import './index.css';

import { createRoot } from 'react-dom/client';

import { App } from './app/App';
import { parseShare, shareFramework, shareHash } from './app/utils';

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
const root = createRoot(container);
let activeWorkspace: string | undefined;
async function openWorkspace() {
  const hash = shareHash(window.location.hash);
  const framework = shareFramework(window.location.search);
  const key = `${framework ?? 'invalid'}:${hash}`;
  if (key === activeWorkspace) return;
  activeWorkspace = key;
  const result = await parseShare(hash, framework);
  if (key === activeWorkspace) root.render(<App key={key} initialFramework={framework ?? 'react'} {...result} />);
}
openWorkspace();
window.addEventListener('hashchange', openWorkspace);
window.addEventListener('popstate', openWorkspace);
