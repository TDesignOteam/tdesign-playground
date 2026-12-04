import 'tdesign-react/es/style/index.css';
import 'virtual:uno.css';
import './index.css';

import { createRoot } from 'react-dom/client';

import { App } from './app/App';
import { parseShare, shareHash } from './app/utils';

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
const root = createRoot(container);
let activeHash: string | undefined;
async function openWorkspace() {
  const hash = shareHash(window.location.hash);
  if (hash === activeHash) return;
  activeHash = hash;
  const result = await parseShare(hash);
  if (hash === activeHash) root.render(<App key={hash} {...result} />);
}
openWorkspace();
window.addEventListener('hashchange', openWorkspace);
