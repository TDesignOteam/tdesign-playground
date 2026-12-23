import { createContext, useContext } from 'react';

import type { Framework, PlaygroundConfig } from '../common';

export const PlaygroundContext = createContext<PlaygroundConfig & {
  hasOtherImports: boolean;
  switchFramework: (framework: Framework, packages: string[]) => void;
} | null>(null);

export function usePlayground() {
  const playground = useContext(PlaygroundContext);
  if (!playground) throw new Error('Playground 尚未初始化。');
  return playground;
}
