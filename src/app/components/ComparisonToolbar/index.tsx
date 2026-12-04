import classNames from 'classnames';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Select, Switch, Tag, Tooltip } from 'tdesign-react';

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
  const multiple = previewIds.length > 1;
  let diffStatus = '等待对比';
  if (waiting) diffStatus = '等待面板就绪';
  else if (visualResult) diffStatus = visualResult.count > 0 ? `${visualResult.count} 处差异` : '暂无差异';

  return (
    <div
      className={classNames(
        styles.toolbar,
        'flex flex-none flex-wrap gap-x-td-8 gap-y-td-4 items-center justify-between',
        'px-td-7 py-td-5 min-h-[80px] max-[620px]:p-td-5 max-[620px]:min-h-0',
        'rounded-td-md bg-td-container',
      )}
    >
      <div className={classNames(styles.syncControls, 'flex flex-wrap gap-x-td-7 gap-y-td-4 min-w-0 items-center max-[620px]:gap-x-td-5')}>
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className={classNames(styles.toggleLabel, 'font-semibold')}>同步多个面板</span>
          <Switch
            value={enabled}
            onChange={value => controls.setEnabled(value)}
          />
        </div>
        <div className={classNames(styles.primaryControls, 'flex gap-td-2 items-center')}>
          <label className="font-normal flex gap-td-5 whitespace-nowrap items-center">
            <span>主面板</span>
            <span className="font-normal flex-none w-[112px] block max-[620px]:w-[84px]">
              <Select
                options={previewIds.map((id, index) => ({ value: id, label: previewNumber(index + 1) }))}
                readOnly={!multiple}
                value={primaryId}
                onChange={(id) => { if (typeof id === 'number') onPrimaryChange(id); }}
              />
            </span>
          </label>
          <Tooltip content="开启同步会重置所有预览，全部面板就绪后可在主面板操作；新增面板、切换版本或重新加载会重新开始对比" placement="bottom">
            <Button
              icon={<InfoCircleIcon />}
              shape="circle"
              size="small"
              variant="text"
            />
          </Tooltip>
        </div>
      </div>
      {multiple && (
        <div className={styles.visualDiff}>
          <span className={classNames(styles.toggleLabel, 'font-semibold')}>高亮差异</span>
          <Switch
            value={visualDiff}
            onChange={value => controls.setVisualDiff(value)}
          />
          <Tooltip content="以主面板为基准逐一对比，差异数量为各组对比之和；同步开启时，等待所有面板就绪后开始对比">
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
      )}
    </div>
  );
};
