import { createPlayground } from '@playground/web';

import { project } from './config';

import type { CompiledExample } from '@playground/web';

const examples = import.meta.glob<CompiledExample>('./assets/examples/*', { eager: true, query: '?playground-example', import: 'default' });

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
createPlayground(container, {
  ...project,
  logo: import.meta.env.BASE_URL + 'favicon.svg',
  examples,
});
