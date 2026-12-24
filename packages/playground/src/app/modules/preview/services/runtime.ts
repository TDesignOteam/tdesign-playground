import { RUNTIMES } from '@common/framework';
import { localRuntimeFiles, reactRuntimeFiles, vueRuntimeFiles } from '@common/runtime';

import { assetEntry, createAssetCache } from './assetCache.ts';
import { fetchNpmFile } from './npm.ts';

import type { Framework } from '@common/framework';
import type { RuntimeFile } from '@common/runtime';

const runtimeCache = createAssetCache<Record<string, string>>(6);

function declaredRange(metadata: unknown, dependency: string) {
  if (!metadata || typeof metadata !== 'object' || !('dependencies' in metadata)) return;

  const dependencies = metadata.dependencies;
  if (!dependencies || typeof dependencies !== 'object' || !(dependency in dependencies)) return;

  const range = (dependencies as Record<string, unknown>)[dependency];
  return typeof range === 'string' ? range : undefined;
}

async function dependencyRange(packageName: string, version: string, dependency: string, signal: AbortSignal) {
  const text = await fetchNpmFile(packageName, version, 'package.json', signal);
  const range = declaredRange(JSON.parse(text), dependency);
  if (!range) throw new Error(`${packageName}@${version} 未声明 ${dependency} 依赖`);
  return range;
}

async function remoteRuntimeFiles(framework: Framework, version: string, signal: AbortSignal): Promise<RuntimeFile[]> {
  if (framework !== 'react') return vueRuntimeFiles(framework, version);

  const major = Number(version.split('.')[0]);
  const [scheduler, objectAssign] = await Promise.all([
    dependencyRange('react-dom', version, 'scheduler', signal),
    major <= 17 ? dependencyRange('react', version, 'object-assign', signal) : undefined,
  ]);
  return reactRuntimeFiles(version, { objectAssign, scheduler });
}

// Vue 3 的全局构建通过顶层变量暴露运行时，工厂需要显式导出
function exportScript(framework: Framework, name: string, script: string) {
  return framework === 'vue-next' && name === 'vue' ? script + '\nmodule.exports = Vue;' : script;
}

/**
 * 按框架和运行时版本加载沙盒模块，默认版本使用同源文件
 */
export function loadRuntime(framework: Framework, version: string, signal: AbortSignal) {
  const local = version === RUNTIMES[framework].version;

  return runtimeCache(framework + '@' + version, 0, async (shared) => {
    const files = local ? localRuntimeFiles(framework) : await remoteRuntimeFiles(framework, version, shared);
    const entries = await Promise.all(files.map(async ({ file, name, packageName, version: fileVersion }) => {
      const script = await fetchNpmFile(packageName, fileVersion, file, shared, local);
      return [name, exportScript(framework, name, script)] as const;
    }));
    return assetEntry(Object.fromEntries(entries), false);
  }, signal);
}
