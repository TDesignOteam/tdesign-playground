import { useState } from 'react';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Select, Switch, Tag, Tooltip } from 'tdesign-react';

import { TooltipIcon } from '@app/components';
import { previewNumber } from '@app/modules/preview';
import { useWorkspaceComparison } from '@app/store/workspace';

import { SyncErrorDialog } from './SyncErrorDialog';

import type { FC } from 'react';

import './index.less';

interface Props {
  onPrimaryChange: (previewId: number) => void;
}

export const ComparisonToolbar: FC<Props> = ({ onPrimaryChange }) => {
  const {
    controls,
    count,
    enabled,
    failedIds,
    panels,
    primaryId,
    pausedIds,
    reproducible,
    visualDiff,
    waiting,
  } = useWorkspaceComparison();

  const options = panels.map(({ id }, index) => ({ value: id, label: previewNumber(index + 1) }));
  const [target, setTarget] = useState(0);
  const scope = options.some(option => option.value === target) ? target : 0;
  const pausedPanels = options.filter(({ value }) => pausedIds.includes(value));

  let status = '等待对比';

  if (waiting) {
    status = '等待面板就绪';
  } else if (count !== undefined) {
    status = count > 0 ? `${count} 处差异` : '暂无差异';
  } else if (failedIds.includes(primaryId)) {
    status = '主面板不可用';
  } else if (failedIds.length) {
    status = '部分面板不可用';
  }

  function selectPrimary(id: unknown) {
    if (typeof id !== 'number') return;

    controls.setPrimary(id);
    onPrimaryChange(id);
  }

  const primary = { id: primaryId, options, select: selectPrimary };
  const sync = { enabled, setEnabled: (value: boolean) => controls.setEnabled(value) };
  const diff = {
    count,
    enabled: visualDiff,
    status,
    setEnabled: (value: boolean) => controls.setVisualDiff(value),
  };

  return (
    <div className="comparison-toolbar">
      <div className="comparison-toolbar__controls">
        {reproducible && (
          <div className="flex gap-td-3 items-center">
            <Button theme="primary" onClick={() => controls.reproduce(scope)}>一键复现</Button>
            <Select
              className="w-[156px]"
              label={<span className="text-td-secondary">复现范围</span>}
              options={[{ value: 0, label: '全部' }, ...options]}
              value={scope}
              onChange={(value) => { if (typeof value === 'number') setTarget(value); }}
            />
          </div>
        )}
        {enabled && (
          <Select
            className="flex-[0_0_128px] min-w-0"
            label={<span className="text-td-secondary">主面板</span>}
            options={primary.options}
            value={primary.id}
            onChange={primary.select}
          />
        )}
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className="font-semibold max-[760px]:[min-inline-size:6em]">同步操作</span>
          <Switch
            value={sync.enabled}
            onChange={sync.setEnabled}
          />
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip="默认独立交互。开启同步会重置预览，一键复现会关闭同步。"
          />
        </div>
        {pausedPanels.length > 0 && (
          <>
            <SyncErrorDialog panels={pausedPanels} onContinue={() => controls.setEnabled(false)} onRestart={() => controls.restart()} />
            <Tooltip content="重新加载所有预览，从初始状态开始同步">
              <Button size="small" theme="warning" variant="outline" onClick={() => controls.restart()}>
                重新同步
              </Button>
            </Tooltip>
          </>
        )}
      </div>
      <div className="comparison-toolbar__diff">
        <span className="font-semibold max-[760px]:[min-inline-size:6em]">高亮差异</span>
        <Switch
          value={diff.enabled}
          onChange={diff.setEnabled}
        />
        <TooltipIcon
          icon={<InfoCircleIcon />}
          tooltip={`以面板 ${options.find(option => option.value === primaryId)?.label} 为基准对比差异`}
        />
        {diff.enabled && (
          <Tag className="comparison-toolbar__diff-status" theme={diff.count ? 'warning' : 'default'} variant="light">
            {diff.status}
          </Tag>
        )}
      </div>
    </div>
  );
};
