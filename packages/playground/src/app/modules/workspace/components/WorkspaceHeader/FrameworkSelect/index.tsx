import { useState } from 'react';
import { Button, Dialog, MessagePlugin, Select, Tag } from 'tdesign-react';

import { createShareUrl, panelLimitMessage } from '@app/modules/share';
import { hasWorkspaceChanges } from '@app/navigation';
import { useProject } from '@app/project';
import { useWorkspaceHeader } from '@app/store/workspace';
import { RUNTIMES } from '@common/framework';

import type { FC } from 'react';
import type { ShareSnapshot } from '@app/modules/share';
import type { Framework } from '@common/framework';

interface Props {
  blocked: boolean;
  snapshot?: ShareSnapshot;
}

export const FrameworkSelect: FC<Props> = ({ blocked, snapshot }) => {
  const { environments, examples, switchFramework } = useProject();
  const { environment, packages, phase, recording } = useWorkspaceHeader();
  const [pending, setPending] = useState<Framework>();
  const limit = panelLimitMessage(snapshot?.panels.length ?? 0);
  const { framework, exampleFile } = environment;
  if (environments.length === 1) return <Tag variant="light">{RUNTIMES[framework].label}</Tag>;

  function select(value: unknown) {
    const next = environments.find(env => env.framework === value);
    if (!next || next.framework === framework) return;

    if (blocked || recording || !snapshot || hasWorkspaceChanges(snapshot, environment, examples[exampleFile])) {
      setPending(next.framework);
    } else {
      switchFramework(next.framework, packages);
    }
  }

  async function copy() {
    if (!snapshot) return;

    try {
      const url = await createShareUrl(snapshot, environment, location.href);
      await navigator.clipboard.writeText(url);
      MessagePlugin.success('分享链接已复制');
    } catch (error) {
      MessagePlugin.error(error instanceof Error ? error.message : '无法复制链接');
    }
  }

  return (
    <>
      <Select
        aria-label="切换框架"
        disabled={Boolean(phase)}
        options={environments.map(env => ({ value: env.framework, label: RUNTIMES[env.framework].label }))}
        style={{ width: 106 }}
        value={framework}
        onChange={select}
      />
      {pending && (
        <Dialog
          confirmBtn="确认切换"
          header={'切换到 ' + RUNTIMES[pending].label + '？'}
          placement="center"
          visible
          width="min(420px, calc(100vw - 32px))"
          onClose={() => setPending(undefined)}
          onConfirm={() => switchFramework(pending, packages)}
        >
          切换后将加载默认示例，重置当前源码、预览面板和已选依赖。
          {recording && snapshot && !snapshot.recording && <p>本次仅分享源码和配置，不包含录制操作。</p>}
          {!limit && snapshot?.recording && <p>链接包含录制的操作和普通输入内容。</p>}
          {snapshot && (
            <div className="mt-td-4">
              {limit ?? <Button size="small" variant="outline" onClick={copy}>复制分享链接</Button>}
            </div>
          )}
        </Dialog>
      )}
    </>
  );
};
