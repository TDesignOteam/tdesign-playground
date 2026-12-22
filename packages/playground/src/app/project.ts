import { createContext, useContext } from 'react';

import type { Framework } from '@common/framework';
import type { PlaygroundConfig } from '@common/project';

export const ProjectContext = createContext<PlaygroundConfig & {
  hasOtherImports: boolean;
  switchFramework: (framework: Framework, packages: string[]) => void;
} | null>(null);

export function useProject() {
  const project = useContext(ProjectContext);
  if (!project) throw new Error('Playground 尚未初始化。');
  return project;
}
