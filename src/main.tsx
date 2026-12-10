import 'tdesign-react/es/style/index.css';
import 'virtual:uno.css';
import './index.css';

import { mountApp } from './app';

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
mountApp(container);
