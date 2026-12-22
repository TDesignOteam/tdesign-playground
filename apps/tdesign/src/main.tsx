import { createPlayground } from '@playground/web';

import { project } from './config';

import type { CompiledExample } from '@playground/web';

const examples = import.meta.glob<CompiledExample>('./assets/examples/*', { eager: true, import: 'default', query: '?playground-example' });

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
createPlayground(container, {
  ...project,
  examples,
  logo: import.meta.env.BASE_URL + 'favicon.svg',
});
