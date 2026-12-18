import { createPlayground } from '@playground/web';

import logo from './assets/images/logo.svg?no-inline';
import { project } from './config';

const examples = import.meta.glob<string>('./assets/examples/*', { eager: true, query: '?raw', import: 'default' });

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
createPlayground(container, {
  ...project,
  logo,
  examples,
});
