import type { CompiledExample } from '../../../../common/config';
import type { PreviewAssets, RunMessage } from '../../../../common/protocol';
import type { ThemeMode } from '../../../../common/theme';

export function runMessage(framework: CompiledExample['framework'], artifact: Pick<CompiledExample, 'javascript' | 'css'>, assets: PreviewAssets, themeMode: ThemeMode, icons?: string): RunMessage {
  return {
    channel: 'playground-run',
    ...assets,
    framework,
    javascript: artifact.javascript,
    themeMode,
    ...(artifact.css === undefined ? {} : { css: artifact.css }),
    ...(icons === undefined ? {} : { icons }),
  };
}
