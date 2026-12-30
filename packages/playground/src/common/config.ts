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
  entry: {
    script: string;
    style: string;
  };
  exampleFile: string;
  framework: Framework;
  icons?: {
    file: string;
    name: string;
  };
  // 旧分享中可单独识别框架的扩展包作用域
  importScope?: string;
  // 运行时版本上限，不包含该版本
  maxRuntime?: string;
  minRelease?: string;
  minRuntime?: string;
  optional?: string[];
  packageName: string;
  repository: string;
  runtimeVariants?: {
    maxRuntime?: string;
    minRuntime: string;
    suffix: string;
    version: string;
  }[];
  version: string;
  bundleImport?: (path: string) => string | undefined;
  extension?: (name: string, repo?: string) => ExtensionPolicy | undefined;
}

interface CompiledSource {
  css?: string;
  dependencies: string[];
  javascript: string;
}

export interface CompiledExample extends CompiledSource {
  framework: Framework;
  source: string;
  vue26Error?: string;
  vue27?: CompiledSource;
  vue27Error?: string;
}

export interface ProjectConfig {
  environments: Environment[];
  name: string;
  storagePrefix: string;
}

export interface PlaygroundConfig extends ProjectConfig {
  examples: Record<string, CompiledExample>;
  logo: string;
}
