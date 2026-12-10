import { useState } from 'react';
import classNames from 'classnames';
import { DeleteIcon, ErrorCircleIcon, LockOnIcon } from 'tdesign-icons-react';
import { Select } from 'tdesign-react';
import { useShallow } from 'zustand/shallow';

import { IconButton } from '../../../common/components/IconButton';
import { isPrPackage, previewNumber, sourceLabel } from '../../utils';
import { isPreviewSyncEnabled, previewReleases, usePreviewWorkspace } from '../../workspace';
import { VersionPreview } from '../VersionPreview';
import { PrPackageInput } from './PrPackageInput';

import styles from './index.module.css';

import type { FC } from 'react';

interface Props {
  position?: number;
  previewId: number;
  onRemove: () => void;
}

export const VersionCard: FC<Props> = ({ previewId, position, onRemove }) => {
  const { changeVersion, framework, isPrimary, prPackages, reload, removeDisabled, revision, runId, syncEnabled, syncError, version, waiting } = usePreviewWorkspace(useShallow(state => ({
    changeVersion: state.changeVersion,
    framework: state.framework,
    isPrimary: state.comparison.primaryId === previewId,
    prPackages: state.prPackages,
    reload: state.controls.restart,
    removeDisabled: state.panels.length < 2,
    revision: state.comparison.revision,
    runId: state.compilation.run?.id,
    syncEnabled: isPreviewSyncEnabled(state),
    syncError: state.comparison.paused[previewId],
    version: state.panels.find(panel => panel.id === previewId)?.version ?? state.catalogState.catalog?.latest ?? '',
    waiting: isPreviewSyncEnabled(state) && state.comparison.waiting,
  })));
  const releases = usePreviewWorkspace(useShallow(previewReleases));
  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState<string>();
  const [versionMenuVisible, setVersionMenuVisible] = useState(false);
  const [versionSearch, setVersionSearch] = useState('');

  const previewLocked = syncEnabled && !isPrimary;
  const previewKey = `${version}-${runId}-${revision}-${attempt}`;
  const number = position === undefined ? undefined : previewNumber(position);
  const prOptions = isPrPackage(version, framework) && !prPackages.includes(version) ? [version, ...prPackages] : prPackages;

  function refreshPackage() {
    if (syncEnabled) {
      setRefreshKey(`${version}-${runId}-${revision + 1}-${attempt}`);
      reload();
      return;
    }
    const nextAttempt = attempt + 1;
    setAttempt(nextAttempt);
    setRefreshKey(`${version}-${runId}-${revision}-${nextAttempt}`);
  }

  function selectVersion(source: string) {
    setRefreshKey(undefined);
    changeVersion(previewId, source);
  }

  function changeVersionMenu(visible: boolean) {
    setVersionMenuVisible(visible);
    if (!visible) setVersionSearch('');
  }

  function importPackage(source: string) {
    changeVersionMenu(false);
    if (source === version) refreshPackage();
    else selectVersion(source);
  }

  return (
    <article className={classNames(styles.card, { [styles.primary]: isPrimary })} data-preview-id={previewId}>
      <header className={styles.header}>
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
        {previewLocked && (
          <IconButton
            className="flex-none"
            icon={syncError ? <ErrorCircleIcon /> : <LockOnIcon />}
            theme={syncError ? 'warning' : undefined}
            tooltip={syncError ? `同步已暂停：${syncError}。重新开启同步可重试。` : '请在主面板操作'}
          />
        )}
        <IconButton
          className="ms-auto flex-none"
          disabled={removeDisabled}
          icon={<DeleteIcon />}
          theme="danger"
          tooltip="删除面板"
          onClick={onRemove}
        />
      </header>
      <div className={classNames(
        'px-td-6 py-td-5 flex-none max-[620px]:px-td-5',
        'border-b border-b-solid border-td-stroke',
      )}
      >
        <label className={styles.field}>
          <span>版本</span>
          <Select
            className={versionMenuVisible ? styles.versionMenuOpen : undefined}
            filterable
            inputProps={{ inputClass: styles.versionInput }}
            inputValue={versionSearch}
            options={[...prOptions.map(source => ({ value: source, label: sourceLabel(source, framework) })), ...releases.map(release => ({ value: release, label: release }))]}
            panelTopContent={(
              <PrPackageInput
                key={version}
                framework={framework}
                onApply={importPackage}
                onEscape={() => changeVersionMenu(false)}
              />
            )}
            popupProps={{ destroyOnClose: true, updateScrollTop: (content) => { content.scrollTop = 0; } }}
            popupVisible={versionMenuVisible}
            size="small"
            value={version}
            onChange={(value) => { if (typeof value === 'string' && value !== version) selectVersion(value); }}
            onInputChange={setVersionSearch}
            onPopupVisibleChange={changeVersionMenu}
          />
        </label>
      </div>
      <VersionPreview
        key={previewKey}
        locked={previewLocked}
        panelNumber={number}
        previewId={previewId}
        refreshPrPackage={refreshKey === previewKey}
        version={version}
        waiting={waiting}
      />
    </article>
  );
};
