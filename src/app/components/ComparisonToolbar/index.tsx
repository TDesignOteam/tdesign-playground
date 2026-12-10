import classNames from 'classnames';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Select, Switch, Tag } from 'tdesign-react';

import { IconButton } from '../../../common/components/IconButton';
import { previewNumber } from '../../../preview/utils';
import { usePreviewWorkspace } from '../../../preview/workspace';

import styles from './index.module.css';

import type { FC } from 'react';

interface Props {
  onPrimaryChange: (previewId: number) => void;
}

export const ComparisonToolbar: FC<Props> = ({ onPrimaryChange }) => {
  const controls = usePreviewWorkspace(state => state.controls);
  const panels = usePreviewWorkspace(state => state.panels);
  const { enabled, primaryId, visualDiff, visualResult, waiting } = usePreviewWorkspace(state => state.comparison);
  let diffStatus = '等待对比';
  if (waiting) diffStatus = '等待面板就绪';
  else if (visualResult) diffStatus = visualResult.count > 0 ? `${visualResult.count} 处差异` : '暂无差异';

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
          options={panels.map(({ id }, index) => ({ value: id, label: previewNumber(index + 1) }))}
          value={primaryId}
          onChange={(id) => { if (typeof id === 'number') onPrimaryChange(id); }}
        />
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className={styles.toggleLabel}>同步多个面板</span>
          <Switch
            value={enabled}
            onChange={value => controls.setEnabled(value)}
          />
          <IconButton
            icon={<InfoCircleIcon />}
            tooltip="操作主面板，其它面板会同步逻辑"
          />
        </div>
      </div>
      <div className={styles.visualDiff}>
        <span className={styles.toggleLabel}>高亮差异</span>
        <Switch
          value={visualDiff}
          onChange={value => controls.setVisualDiff(value)}
        />
        <IconButton
          icon={<InfoCircleIcon />}
          tooltip="与主面板对比，显示差异总数"
        />
        {visualDiff && (
          <Tag className={styles.diffStatus} theme={visualResult?.count ? 'warning' : 'default'} variant="light">
            {diffStatus}
          </Tag>
        )}
      </div>
    </div>
  );
};
