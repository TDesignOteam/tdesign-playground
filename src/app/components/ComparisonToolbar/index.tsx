import classNames from 'classnames';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Select, Switch, Tag, Tooltip } from 'tdesign-react';

import { IconButton } from '../../../common/components/IconButton';
import { previewNumber } from '../../../preview/utils';

import styles from './index.module.css';

import type { FC } from 'react';
import type { ComparisonState, useComparison } from '../../../comparison/hooks';

interface Props {
  controls: ReturnType<typeof useComparison>['controls'];
  previewIds: number[];
  state: ComparisonState;
  onPrimaryChange: (previewId: number) => void;
}

export const ComparisonToolbar: FC<Props> = ({ controls, state, previewIds, onPrimaryChange }) => {
  const { enabled, primaryId, visualDiff, visualResult, waiting } = state;
  let diffStatus = '等待对比';
  if (waiting) diffStatus = '等待面板就绪';
  else if (visualResult) diffStatus = visualResult.count > 0 ? `${visualResult.count} 处差异` : '暂无差异';

  return (
    <div
      className={classNames(
        'flex flex-none flex-wrap gap-x-td-8 gap-y-td-4 items-center justify-between',
        'px-td-7 py-td-5 min-h-[80px] max-[620px]:p-td-5 max-[620px]:min-h-0',
        'border border-solid border-td-stroke',
        'rounded-td-md bg-td-container',
      )}
    >
      <div className={styles.syncControls}>
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className={styles.toggleLabel}>同步多个面板</span>
          <Switch
            value={enabled}
            onChange={value => controls.setEnabled(value)}
          />
        </div>
        <div className={styles.primaryControls}>
          <Select
            className="flex-[0_0_128px] min-w-0"
            label={<span className="text-td-secondary">主面板</span>}
            options={previewIds.map((id, index) => ({ value: id, label: previewNumber(index + 1) }))}
            value={primaryId}
            onChange={(id) => { if (typeof id === 'number') onPrimaryChange(id); }}
          />
          <IconButton
            icon={<InfoCircleIcon />}
            placement="bottom"
            tooltip="全部就绪后，主面板的操作会同步到其它面板"
          />
        </div>
      </div>
      <div className={styles.visualDiff}>
        <span className={styles.toggleLabel}>高亮差异</span>
        <Switch
          value={visualDiff}
          onChange={value => controls.setVisualDiff(value)}
        />
        <Tooltip content="与主面板对比，显示差异总数">
          <span className={styles.diffStatus}>
            {visualDiff
              ? (
                  <Tag theme={visualResult?.count ? 'warning' : 'default'} variant="light">
                    {diffStatus}
                  </Tag>
                )
              : <span className="text-td-body-sm text-td-secondary">未开启</span>}
          </span>
        </Tooltip>
      </div>
    </div>
  );
};
