import classNames from 'classnames';
import { DeleteIcon, ErrorCircleIcon, LockOnIcon } from 'tdesign-icons-react';

import { TooltipIcon } from '../../../../components';
import { previewNumber } from '../../utils';
import { VersionPreview } from '../VersionPreview';
import { useVersionCard } from './useVersionCard';
import { VersionSelect } from './VersionSelect';

import type { FC } from 'react';

import './index.less';

interface Props {
  position?: number;
  previewId: number;
  onRemove: () => void;
}

export const VersionCard: FC<Props> = ({ previewId, position, onRemove }) => {
  const panel = useVersionCard(previewId);
  const { syncError } = panel;
  const number = position === undefined ? undefined : previewNumber(position);

  return (
    <article
      className={classNames('version-card', { 'version-card--primary': panel.isPrimary })}
      data-preview-id={previewId}
    >
      <header className="version-card__header">
        <h3 className={classNames(
          'flex flex-none gap-td-4 min-w-0 whitespace-nowrap items-center',
          'text-td-title-sm font-semibold',
        )}
        >
          {number && (
            <span className={classNames(
              'grid h-td-comp-xs min-w-td-9 place-items-center',
              'px-td-2 rounded-td-md bg-td-light',
              'text-td font-medium tabular-nums',
            )}
            >
              {number}
            </span>
          )}
          预览
        </h3>
        {panel.locked && (
          <TooltipIcon
            icon={syncError ? <ErrorCircleIcon /> : <LockOnIcon />}
            theme={syncError ? 'warning' : undefined}
            tooltip={syncError ? `同步已暂停：${syncError}。重新开启同步可重试。` : '请在主面板操作'}
          />
        )}
        <TooltipIcon
          className="version-card__remove"
          disabled={panel.removeDisabled}
          icon={<DeleteIcon />}
          theme="danger"
          tooltip="删除面板"
          onClick={onRemove}
        />
      </header>
      <VersionSelect version={panel.version} onSelect={panel.selectVersion} />
      <VersionPreview
        key={panel.previewKey}
        locked={panel.locked}
        panelNumber={number}
        previewId={previewId}
        refreshPkg={panel.refreshPkg}
        version={panel.version}
        waiting={panel.waiting}
      />
    </article>
  );
};
