import { createRunner } from 'tdesign-playground/runner';

import { project } from './config';

if (location.hostname === '127.0.0.1') {
  Object.assign(window, { runPlayground: createRunner(project) });
}
