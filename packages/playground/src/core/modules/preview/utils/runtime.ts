import { RUNTIMES } from '@playground/common/framework';

import { compareReleases, isLibraryRelease, isRelease } from './versions';

import type { Environment } from '@playground/common/config';

function inRange(version: string, { maxRuntime, minRuntime }: Pick<Environment, 'minRuntime' | 'maxRuntime'>) {
  if (minRuntime && compareReleases(version, minRuntime) < 0) return false;
  if (maxRuntime && compareReleases(version, maxRuntime) >= 0) return false;
  return true;
}

/**
 * 查找运行时对应的主库发布分支
 */
export function runtimeVariant(version: string, environment: Environment) {
  return environment.runtimeVariants?.find(variant => inRange(version, variant));
}

/**
 * 校验运行时版本是否处于环境支持的稳定版本范围内
 */
export function isSupportedRuntime(version: unknown, environment: Environment): version is string {
  if (!isRelease(version)) return false;

  const { framework } = environment;

  if (framework !== 'react' && version.split('.')[0] !== RUNTIMES[framework].version.split('.')[0]) {
    return false;
  }
  return inRange(version, environment) || Boolean(runtimeVariant(version, environment));
}

/**
 * 校验主库与运行时是否属于同一发布分支
 */
export function isRuntimePair(version: string, runtime: string, environment: Environment) {
  const variant = environment.runtimeVariants?.find(item => version.endsWith(item.suffix));
  return inRange(runtime, variant ?? environment);
}

/**
 * 主库切换发布分支时选择兼容运行时
 */
export function pairedRuntime(version: string, runtime: string | undefined, environment: Environment) {
  if (!isLibraryRelease(version, environment)) return runtime;

  const current = runtime ?? RUNTIMES[environment.framework].version;
  if (isRuntimePair(version, current, environment)) return runtime;
  return environment.runtimeVariants?.find(item => version.endsWith(item.suffix))?.version;
}

/**
 * 运行时切换发布分支时优先保留主库版本号，否则选择最新的兼容发布
 */
export function pairedVersion(version: string, runtime: string, releases: string[], environment: Environment) {
  const suffix = runtimeVariant(runtime, environment)?.suffix ?? '';
  const previous = environment.runtimeVariants?.find(item => version.endsWith(item.suffix));
  const base = previous ? version.slice(0, -previous.suffix.length) : version;
  const paired = base + suffix;
  if (releases.includes(paired)) return paired;
  return releases.find(value => isRuntimePair(value, runtime, environment));
}
