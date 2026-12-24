import classNames from 'classnames';
import { BrowseOffIcon, DeleteIcon, EllipsisIcon, ErrorCircleIcon, FlagIcon, FullscreenExitIcon, FullscreenIcon, LockOnIcon } from 'tdesign-icons-react';
import { Button, Dropdown } from 'tdesign-react';

import { TooltipIcon } from '@app/components';

import { previewNumber } from '../../utils';
import { VersionPreview } from '../VersionPreview';
import { useVersionCard } from './useVersionCard';
import { VersionSelect } from './VersionSelect';

import type { FC } from 'react';

import './index.less';

interface Props {
  position?: number;
  previewId: number;
  solo: boolean;
  onHide: () => void;
  onMaximize: () => void;
  onRemove: () => void;
  onRestore: () => void;
  onRetry: () => void;
}

export const VersionCard: FC<Props> = ({ position, previewId, solo, onHide, onMaximize, onRemove, onRestore, onRetry }) => {
  const number = position === undefined ? undefined : previewNumber(position);

  const panel = useVersionCard(previewId);
  const { syncEnabled, syncPaused } = panel;
  const primaryLabel = syncEnabled ? '主面板' : '基准面板';
  const lockHint = panel.frozen && (!panel.recording || !syncEnabled) ? '操作期间已锁定' : '请在主面板操作';

  return (
    <article
      className={classNames('version-card', { 'version-card--primary': panel.isPrimary })}
      data-preview-id={previewId}
    >
      <header className="version-card__header">
        <h3 className="version-card__title">
          {number && (
            <span className="version-card__number">{number}</span>
          )}
          {panel.isPrimary ? primaryLabel : '对比面板'}
        </h3>
        {panel.recording && !panel.locked && <span className="text-td-error">● 录制中</span>}
        {(syncPaused || panel.locked) && (
          <TooltipIcon
            icon={syncPaused ? <ErrorCircleIcon /> : <LockOnIcon />}
            theme={syncPaused ? 'warning' : undefined}
            tooltip={syncPaused ? '此面板已暂停同步' : lockHint}
          />
        )}
        <div ref={(node) => { if (node) node.inert = panel.frozen; }} className="version-card__actions inert:opacity-40">
          {number && (
            <>
              <TooltipIcon
                icon={solo ? <FullscreenExitIcon /> : <FullscreenIcon />}
                tooltip={solo ? '恢复全部面板' : '放大面板'}
                onClick={solo ? onRestore : onMaximize}
              />
              <Dropdown
                maxColumnWidth={160}
                options={[
                  { content: `设为${primaryLabel}`, disabled: panel.isPrimary || panel.frozen, prefixIcon: <FlagIcon />, onClick: panel.setPrimary },
                  { content: '隐藏面板', disabled: solo, prefixIcon: <BrowseOffIcon />, onClick: onHide },
                  { content: '删除面板', prefixIcon: <DeleteIcon />, theme: 'error', onClick: onRemove },
                ]}
                placement="bottom-right"
                trigger="click"
              >
                <Button icon={<EllipsisIcon />} shape="circle" size="small" title="更多面板操作" variant="text" />
              </Dropdown>
            </>
          )}
        </div>
      </header>
      <VersionSelect
        extensions={panel.extensions}
        frozen={panel.frozen}
        prNumber={panel.prNumber}
        recording={panel.recording}
        runtimeVersion={panel.runtimeVersion}
        version={panel.version}
        onSelect={panel.selectVersion}
      />
      <VersionPreview
        key={panel.previewKey}
        locked={panel.locked}
        panelNumber={number}
        previewId={previewId}
        version={panel.version}
        waiting={panel.waiting}
        onRetry={onRetry}
      />
    </article>
  );
};
