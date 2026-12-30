import { parseExtension } from '@playground/common/extensions';
import { replayTargets } from '@playground/common/record';

import type { Environment } from '@playground/common/config';
import type { Recording } from '@playground/common/record';
import type { PanelConfig } from '@playground/core/modules/workspace/types';

const PR_REF = /@(\d{1,6})$/;

/**
 * 将预览包引用固定到已加载的提交和依赖版本
 */
export function pinPanel(panel: PanelConfig, commit?: string, resolved?: Map<string, string>): PanelConfig {
  const { runtimeVersion, version } = panel;
  const prRef = commit && PR_REF.exec(version);
  const prNumber = prRef ? Number(prRef[1]) : panel.prNumber;

  // 扩展固定到提交后不再包含 PR 编号，按固定地址保留来源
  const extensionPrNumbers: Record<string, number> = {};
  const extensions = panel.extensions?.map((source) => {
    const pinned = resolved?.get(source) ?? source;
    const number = panel.extensionPrNumbers?.[source] ?? Number(PR_REF.exec(source)?.[1]);
    if (number && !PR_REF.test(pinned)) extensionPrNumbers[pinned] = number;
    return pinned;
  });

  return {
    ...(Object.keys(extensionPrNumbers).length && { extensionPrNumbers }),
    extensions,
    id: panel.id,
    ...(prNumber ? { prNumber } : {}),
    ...(runtimeVersion ? { runtimeVersion } : {}),
    version: prRef ? version.slice(0, prRef.index + 1) + commit : version,
  };
}

/**
 * 普通分享固定已运行的依赖，未参与本次运行的扩展保留原选择
 */
export function resolvedPanels(panels: PanelConfig[], loaded: Record<number, PanelConfig>, readyIds: number[], environment: Environment) {
  return panels.map((panel) => {
    const actual = loaded[panel.id];
    if (!actual || !readyIds.includes(panel.id)) return panel;

    const pinned = new Map(actual.extensions?.map(source => [parseExtension(source, environment)?.name, source]));
    const extensions = panel.extensions?.map(source => pinned.get(parseExtension(source, environment)?.name) ?? source);

    const iconVersion = actual.iconVersion ?? panel.iconVersion;

    if (panel.version === actual.version && panel.iconVersion === iconVersion && panel.runtimeVersion === actual.runtimeVersion
      && !extensions?.some((source, index) => source !== panel.extensions?.[index])) return panel;

    const { prNumber, runtimeVersion } = actual;

    return {
      ...panel,
      ...(actual.extensionPrNumbers && { extensionPrNumbers: actual.extensionPrNumbers }),
      version: actual.version,
      ...(prNumber ? { prNumber } : {}),
      ...(runtimeVersion ? { runtimeVersion } : {}),
      extensions,
      iconVersion,
    };
  });
}

/**
 * 录制目标只使用回放时实际加载的固定版本
 */
export function sharePanels(panels: PanelConfig[], loaded: Record<number, PanelConfig>, recording: Recording) {
  const targets = replayTargets(recording, panels.map(panel => panel.id));
  return panels.map(panel => targets.includes(panel.id) ? loaded[panel.id] ?? panel : panel);
}

/**
 * 转发时只校验录制目标，避免其它面板自动解析版本后丢失录制
 */
export function unchangedTargets(initial: PanelConfig[], current: PanelConfig[], targets: number[]) {
  return targets.every((id) => {
    const before = initial.find(panel => panel.id === id);
    const after = current.find(panel => panel.id === id);

    if (!before || !after || before.version !== after.version || before.iconVersion !== after.iconVersion
      || before.runtimeVersion !== after.runtimeVersion) return false;

    const selected = after.extensions ?? [];
    const original = before.extensions ?? [];
    return selected.length === original.length && original.every(source => selected.includes(source));
  });
}
