import classNames from 'classnames';
import { BrowseOffIcon, DeleteIcon, ErrorCircleIcon, FullscreenExitIcon, FullscreenIcon, LockOnIcon } from 'tdesign-icons-react';

import { TooltipIcon } from '@app/components';
import { useWorkspaceVersions } from '@app/store/workspace';

import { parsePkg, previewNumber, reviewLabel } from '../../utils';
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
}

export const VersionCard: FC<Props> = ({ previewId, position, solo, onHide, onMaximize, onRestore, onRemove }) => {
  const panel = useVersionCard(previewId);
  const { framework, review } = useWorkspaceVersions();
  const sha = parsePkg(panel.version, framework)?.ref;
  const label = reviewLabel(sha, review);
  const { syncPaused } = panel;
  const number = position === undefined ? undefined : previewNumber(position);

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
          {review && label
            ? (
                <a className="text-td-brand truncate" href={`https://github.com/${review.repo}/commit/${sha}`} rel="noreferrer" target="_blank">
                  {label}
                  {' '}
                  ↗
                </a>
              )
            : '预览'}
        </h3>
        {(syncPaused || panel.locked) && (
          <TooltipIcon
            icon={syncPaused ? <ErrorCircleIcon /> : <LockOnIcon />}
            theme={syncPaused ? 'warning' : undefined}
            tooltip={syncPaused ? '此面板已暂停同步' : '请在主面板操作'}
          />
        )}
        <div className="version-card__actions">
          {number && !solo && <TooltipIcon icon={<BrowseOffIcon />} tooltip="隐藏面板" onClick={onHide} />}
          {number && (
            <TooltipIcon
              icon={solo ? <FullscreenExitIcon /> : <FullscreenIcon />}
              tooltip={solo ? '恢复全部面板' : '放大此面板'}
              onClick={solo ? onRestore : onMaximize}
            />
          )}
          <TooltipIcon
            disabled={panel.removeDisabled}
            icon={<DeleteIcon />}
            theme="danger"
            tooltip="删除面板"
            onClick={onRemove}
          />
        </div>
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
