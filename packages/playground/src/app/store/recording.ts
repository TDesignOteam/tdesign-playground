import { replayTargets } from '../../common/recording.ts';

import type { SharePanel } from '@app/modules/share';
import type { Recording } from '@common/recording';

/**
 * 将预览包引用固定到已加载的提交和依赖版本
 */
export function pinPanel(panel: SharePanel, commit?: string, resolved?: Map<string, string>): SharePanel {
  const { version, extensions } = panel;

  return {
    id: panel.id,
    version: commit ? version.replace(/@\d{1,6}$/, '@' + commit) : version,
    extensions: extensions?.map(source => resolved?.get(source) ?? source),
  };
}

/**
 * 分享和回放使用当前面板实际加载的依赖，未参与回放的面板保留候选配置
 */
export function sharePanels(panels: SharePanel[], loaded: Record<number, SharePanel>, recording?: Recording) {
  const targets = recording && replayTargets(recording, panels.map(panel => panel.id));

  return panels.map((panel) => {
    const actual = loaded[panel.id];
    if (!actual) return panel;
    return targets?.includes(panel.id) ? actual : { ...panel, version: actual.version };
  });
}
