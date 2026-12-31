import { isObject } from '@playground/common/validation';
import { isShareSnapshot } from '@playground/core/modules/share';

import type { Environment } from '@playground/common/config';
import type { ShareSnapshot } from '@playground/core/modules/share';
import type { PanelConfig } from '@playground/core/modules/workspace/types';

export interface DemoConfig extends Pick<ShareSnapshot, 'framework' | 'source'> {
  panels?: Partial<Pick<PanelConfig, 'extensions' | 'id' | 'runtimeVersion' | 'version'>>[];
  primaryId?: number;
  syncEnabled?: boolean;
  theme?: ShareSnapshot['theme'];
  visualDiff?: boolean;
}

/**
 * 补齐示例配置并按分享页的框架和依赖规则校验
 */
export function resolveDemo(config: unknown, environments: Environment[]) {
  if (!isObject(config)) return;

  const environment = environments.find(item => item.framework === config.framework);
  if (!environment) return;

  const { panels = [{}], source, syncEnabled = false, theme = 'light', visualDiff = false } = config;
  if (!Array.isArray(panels)) return;

  const normalized = [];

  for (const [index, panel] of panels.entries()) {
    if (!isObject(panel)) return;

    const { extensions, id = index + 1, runtimeVersion, version = environment.version } = panel;

    normalized.push({
      extensions,
      id,
      runtimeVersion,
      version,
    });
  }

  const { primaryId = normalized[0]?.id } = config;
  const snapshot = {
    framework: environment.framework,
    panels: normalized,
    primaryId,
    source,
    syncEnabled,
    theme,
    visualDiff,
  };
  if (!isShareSnapshot(snapshot, environment)) return;
  return {
    environment,
    snapshot,
  };
}
