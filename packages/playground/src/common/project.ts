import type { Framework } from './framework';

interface ExtensionPolicy {
  libraryImport?: string;
  repo?: string;
  style?: string;
  title: string;
  verifyRepository?: boolean;
}

/**
 * 由应用声明单个框架的资源入口、可选依赖和导入策略
 */
export interface Environment {
  entry: { script: string; style: string };
  exampleFile: string;
  framework: Framework;
  icons?: { file: string; name: string };
  minRelease?: string;
  minRuntime?: string;
  optional?: string[];
  packageName: string;
  repository: string;
  version: string;
  bundleImport?: (path: string) => string | undefined;
  extension?: (name: string, repo?: string) => ExtensionPolicy | undefined;
}

export interface CompiledExample {
  css?: string;
  dependencies: string[];
  framework: Framework;
  javascript: string;
  source: string;
}

export interface PlaygroundConfig {
  environments: Environment[];
  examples: Record<string, CompiledExample>;
  logo: string;
  name: string;
  storagePrefix: string;
}
