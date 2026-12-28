import { createContext, useContext } from 'react';

import type { PlaygroundConfig } from '../common/config';
import type { Framework } from '../common/framework';

export const PlaygroundContext = createContext<PlaygroundConfig & {
  switchFramework: (framework: Framework, packages: string[]) => void;
} | null>(null);

export function usePlayground() {
  const playground = useContext(PlaygroundContext);
  if (!playground) throw new Error('Playground 尚未初始化。');
  return playground;
}
