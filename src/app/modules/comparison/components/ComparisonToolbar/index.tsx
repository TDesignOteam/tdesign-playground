import classNames from 'classnames';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Select, Switch, Tag } from 'tdesign-react';

import { TooltipIcon } from '../../../../components';
import { useWorkspaceComparison } from '../../../../store/workspace';
import { previewNumber } from '../../../preview';

import styles from './index.module.css';

import type { FC } from 'react';

interface Props {
  onPrimaryChange: (previewId: number) => void;
}

export const ComparisonToolbar: FC<Props> = ({ onPrimaryChange }) => {
  const { controls, count, enabled, panels, primaryId, visualDiff, waiting } = useWorkspaceComparison();

  const options = panels.map(({ id }, index) => ({ value: id, label: previewNumber(index + 1) }));

  let status = '等待对比';

  if (waiting) {
    status = '等待面板就绪';
  } else if (count !== undefined) {
    status = count > 0 ? `${count} 处差异` : '暂无差异';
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
    <div
      className={classNames(
        'flex flex-none flex-wrap gap-x-td-7 gap-y-td-4 items-center',
        'px-td-7 py-td-5 min-h-[80px] max-[620px]:p-td-5 max-[620px]:min-h-0',
        'border border-solid border-td-stroke',
        'rounded-td-md bg-td-container',
      )}
    >
      <div className={styles.syncControls}>
        <Select
          className="flex-[0_0_128px] min-w-0"
          label={<span className="text-td-secondary">主面板</span>}
          options={primary.options}
          value={primary.id}
          onChange={primary.select}
        />
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className={styles.toggleLabel}>同步多个面板</span>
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
      <div className={styles.visualDiff}>
        <span className={styles.toggleLabel}>高亮差异</span>
        <Switch
          value={diff.enabled}
          onChange={diff.setEnabled}
        />
        <TooltipIcon
          icon={<InfoCircleIcon />}
          tooltip="与主面板对比，显示差异总数"
        />
        {diff.enabled && (
          <Tag className={styles.diffStatus} theme={diff.count ? 'warning' : 'default'} variant="light">
            {diff.status}
          </Tag>
        )}
      </div>
    </div>
  );
};
