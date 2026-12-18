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
  entry: { global: string; script: string; style: string };
  exampleFile: string;
  framework: Framework;
  icons?: { file: string; name: string };
  minRelease?: string;
  optional?: string[];
  packageName: string;
  repository: string;
  version: string;
  bundleImport?: (path: string) => string | undefined;
  extension?: (name: string, repo?: string) => ExtensionPolicy | undefined;
}

export interface PlaygroundConfig {
  environments: Environment[];
  examples: Record<string, string>;
  logo: string;
  name: string;
  storagePrefix: string;
}
