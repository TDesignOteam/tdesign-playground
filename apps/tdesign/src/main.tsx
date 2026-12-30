import { createPlayground } from 'tdesign-playground/core';

import { project } from './config';

import type { CompiledExample } from 'tdesign-playground/common';

const examples = import.meta.glob<CompiledExample>('./assets/examples/*', {
  eager: true,
  import: 'default',
  query: '?playground-example',
});

const container = document.getElementById('root');
if (!container) throw new Error('Playground root element is missing.');
createPlayground(container, {
  ...project,
  examples,
  logo: import.meta.env.BASE_URL + 'favicon.svg',
});
