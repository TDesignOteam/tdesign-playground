import classNames from 'classnames';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Select, Switch, Tag } from 'tdesign-react';

import { TooltipIcon } from '../../../../components';
import { useWorkspaceComparison } from '../../../../store/workspace';
import { previewNumber } from '../../../preview';

import type { FC } from 'react';

import './index.less';

interface Props {
  onPrimaryChange: (previewId: number) => void;
}

export const ComparisonToolbar: FC<Props> = ({ onPrimaryChange }) => {
  const { controls, count, enabled, failedIds, panels, primaryId, visualDiff, waiting } = useWorkspaceComparison();

  const options = panels.map(({ id }, index) => ({ value: id, label: previewNumber(index + 1) }));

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
      <div className={classNames(
        'flex flex-wrap gap-x-td-7 gap-y-td-4 items-center max-[620px]:gap-x-td-5',
        'min-w-0 max-[760px]:w-full',
      )}
      >
        <Select
          className="flex-[0_0_128px] min-w-0"
          label={<span className="text-td-secondary">主面板</span>}
          options={primary.options}
          value={primary.id}
          onChange={primary.select}
        />
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className="font-semibold max-[760px]:[min-inline-size:6em]">同步多个面板</span>
          <Switch
            value={sync.enabled}
            onChange={sync.setEnabled}
          />
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip="操作主面板，其它面板会同步逻辑"
          />
        </div>
      </div>
      <div className={classNames(
        'flex flex-none gap-td-4 whitespace-nowrap items-center',
        'ps-td-7 max-[760px]:ps-0 max-[760px]:w-full',
        'border-s border-s-solid border-td-stroke max-[760px]:border-s-0',
      )}
      >
        <span className="font-semibold max-[760px]:[min-inline-size:6em]">高亮差异</span>
        <Switch
          value={diff.enabled}
          onChange={diff.setEnabled}
        />
        <TooltipIcon
          icon={<InfoCircleIcon />}
          tooltip="与主面板对比，显示差异总数"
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
