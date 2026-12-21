import type { SharePanel } from '@app/modules/share';
import type { Recording } from '@common/recording';
import type { ThemeMode } from '@common/theme';

/**
 * 保存录制时的运行环境，用于校验回放和分享的一致性
 */
export interface RecordingContext {
  panels: {
    // 预览实际解析的版本及依赖
    pinned: SharePanel;
    // 用户选择的版本及依赖
    selected: SharePanel;
  }[];
  source: string;
  theme: ThemeMode;
}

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
 * 录制目标使用录制时的快照。普通面板只有在当前选择与加载请求一致时才固定主库提交。
 */
export function sharePanels(panels: SharePanel[], loaded: Record<number, SharePanel & { selectedVersion: string }>, recorded?: RecordingContext) {
  return panels.map((panel) => {
    const target = recorded?.panels.find(({ selected }) => selected.id === panel.id);
    if (target) return target.pinned;

    const actual = loaded[panel.id];
    return actual?.selectedVersion === panel.version ? { ...panel, version: actual.version } : panel;
  });
}

export function captureContext(recording: Recording, source: string, theme: ThemeMode, panels: SharePanel[], loaded: Record<number, SharePanel>) {
  const { enabled: syncEnabled, primaryId } = recording;
  const selected = panels.filter(panel => syncEnabled || panel.id === primaryId);
  return { source, theme, panels: selected.map(panel => ({ selected: panel, pinned: loaded[panel.id] ?? panel })) };
}

function matches(panel: SharePanel, current?: SharePanel) {
  return panel.version === current?.version && (panel.extensions ?? []).join('|') === (current.extensions ?? []).join('|');
}

export function recordingIssue(context: RecordingContext, recording: Recording, source: string, theme: ThemeMode, panels: SharePanel[], loaded: Record<number, SharePanel>) {
  if (source !== context.source) return '源码已修改';
  if (theme !== context.theme) return '主题已切换';
  // 单面板录制不受其他面板增删影响
  if (recording.enabled && panels.length !== context.panels.length) return '面板数量已变化';

  for (const { selected: panel, pinned } of context.panels) {
    const current = panels.find(item => item.id === panel.id);
    if (!current) return '录制面板已删除';
    if (!matches(panel, current)) return '面板版本或依赖已修改';
    if (loaded[panel.id] && (!matches(pinned, loaded[panel.id]) || pinned.iconVersion !== loaded[panel.id].iconVersion)) return '实际加载的依赖版本已变化';
  }
}
