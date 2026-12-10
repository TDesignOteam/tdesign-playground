import { useState } from 'react';
import classNames from 'classnames';
import { DeleteIcon, ErrorCircleIcon, LockOnIcon } from 'tdesign-icons-react';
import { Select } from 'tdesign-react';

import { IconButton } from '../../../common/components/IconButton';
import { isPrPackage, previewNumber, sourceLabel } from '../../utils';
import { VersionPreview } from '../VersionPreview';
import { PrPackageInput } from './PrPackageInput';

import styles from './index.module.css';

import type { FC } from 'react';
import type { Framework } from '../../../common/framework';
import type { ThemeMode } from '../../../common/theme';
import type { CompiledDemo } from '../../../editor/types';
import type { PreviewConnection } from '../../hooks';

interface Props {
  compiling: boolean;
  connection: PreviewConnection;
  framework: Framework;
  isPrimary: boolean;
  position?: number;
  previewId: number;
  prPackages: string[];
  releases: string[];
  removeDisabled: boolean;
  revision: number;
  run: CompiledDemo | null;
  syncEnabled: boolean;
  syncError?: string;
  themeMode: ThemeMode;
  version: string;
  waiting: boolean;
  onChange: (version: string) => void;
  onPrPackageLoaded: (source: string) => void;
  onReloadAll: () => void;
  onRemove: () => void;
}

export const VersionCard: FC<Props> = ({ previewId, position, isPrimary, version, themeMode, releases, prPackages, onChange, compiling, run, onPrPackageLoaded, connection, framework, onRemove, removeDisabled, revision, syncEnabled, syncError, waiting, onReloadAll }) => {
  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState<string>();
  const [versionMenuVisible, setVersionMenuVisible] = useState(false);
  const [versionSearch, setVersionSearch] = useState('');

  const previewLocked = syncEnabled && !isPrimary;
  const previewKey = `${version}-${run?.id}-${revision}-${attempt}`;
  const number = position === undefined ? undefined : previewNumber(position);
  const prOptions = isPrPackage(version, framework) && !prPackages.includes(version) ? [version, ...prPackages] : prPackages;

  function refreshPackage() {
    if (syncEnabled) {
      setRefreshKey(`${version}-${run?.id}-${revision + 1}-${attempt}`);
      onReloadAll();
      return;
    }
    const nextAttempt = attempt + 1;
    setAttempt(nextAttempt);
    setRefreshKey(`${version}-${run?.id}-${revision}-${nextAttempt}`);
  }

  function changeVersion(source: string) {
    setRefreshKey(undefined);
    onChange(source);
  }

  function changeVersionMenu(visible: boolean) {
    setVersionMenuVisible(visible);
    if (!visible) setVersionSearch('');
  }

  function importPackage(source: string) {
    changeVersionMenu(false);
    if (source === version) refreshPackage();
    else changeVersion(source);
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
            onChange={(value) => { if (typeof value === 'string' && value !== version) changeVersion(value); }}
            onInputChange={setVersionSearch}
            onPopupVisibleChange={changeVersionMenu}
          />
        </label>
      </div>
      <VersionPreview
        key={previewKey}
        compiling={compiling}
        connection={connection}
        framework={framework}
        locked={previewLocked}
        panelNumber={number}
        previewId={previewId}
        refreshPrPackage={refreshKey === previewKey}
        run={run}
        themeMode={themeMode}
        version={version}
        waiting={waiting}
        onPrPackageLoaded={onPrPackageLoaded}
      />
    </article>
  );
};
