import { mountPreview } from '@playground/web/preview';

import { controls, formLabel, prepareLibrary } from './adapter';
import { project } from './config';

mountPreview(project.environments, { controls: { ...controls, formLabel }, prepareLibrary });
