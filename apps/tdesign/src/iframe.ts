import { mountIframe } from '@tdesign/playground/iframe';

import { controls, formLabel, prepareLibrary } from './adapter';
import { project } from './config';

mountIframe(project.environments, {
  controls: {
    ...controls,
    formLabel,
  },
  prepareLibrary,
});
