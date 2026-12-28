import type { Environment } from '@playground/common/config';

export function createEnvironment(overrides: Partial<Environment> = {}): Environment {
  return {
    entry: {
      script: 'index.js',
      style: 'index.css',
    },
    exampleFile: 'example.ts',
    framework: 'react',
    packageName: 'demo',
    repository: 'org/demo',
    version: '1.0.0',
    ...overrides,
  };
}
