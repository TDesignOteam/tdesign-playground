import { useCallback, useState } from 'react';
import classNames from 'classnames';
import { DeleteIcon, RefreshIcon } from 'tdesign-icons-react';
import { Button, Select, Tooltip } from 'tdesign-react';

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
  connection: PreviewConnection;
  framework: Framework;
  isPrimary: boolean;
  position: number;
  previewId: number;
  prPackages: string[];
  releases: string[];
  removeDisabledReason?: string;
  revision: number;
  run: CompiledDemo | null;
  syncEnabled: boolean;
  themeMode: ThemeMode;
  version: string;
  waiting: boolean;
  onChange: (version: string) => void;
  onPrPackageLoaded: (source: string) => void;
  onReloadAll: () => void;
  onRemove: () => void;
}

export const VersionCard: FC<Props> = ({ previewId, position, isPrimary, version, themeMode, releases, prPackages, onChange, run, onPrPackageLoaded, connection, framework, onRemove, removeDisabledReason, revision, syncEnabled, waiting, onReloadAll }) => {
  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState<string>();
  const [settledPreviewKey, setSettledPreviewKey] = useState<string | null>(null);
  const [versionMenuVisible, setVersionMenuVisible] = useState(false);
  const [versionSearch, setVersionSearch] = useState('');

  const previewKey = `${version}-${run?.id}-${revision}-${attempt}`;
  const loading = run !== null && settledPreviewKey !== previewKey;
  const number = previewNumber(position);
  const prOptions = isPrPackage(version, framework) && !prPackages.includes(version) ? [version, ...prPackages] : prPackages;

  const onSettled = useCallback(() => setSettledPreviewKey(previewKey), [previewKey]);

  function reload() {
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
    if (source === version) reload();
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
          <span className={classNames(
            'grid h-td-comp-xs min-w-td-9 place-items-center',
            'px-td-2 rounded-td-md bg-td-light',
            'text-td font-medium tabular-nums',
          )}
          >
            {number}
          </span>
          预览面板
        </h3>
        <div className="ms-auto flex flex-none gap-td-2 items-center">
          <Tooltip content={syncEnabled ? '重新加载所有面板' : '重新加载此面板'}>
            <Button
              disabled={!run || loading}
              icon={<RefreshIcon />}
              loading={loading}
              shape="square"
              size="small"
              tag="button"
              variant="text"
              onClick={reload}
            />
          </Tooltip>
          <Tooltip content="删除面板">
            <Button
              disabled={Boolean(removeDisabledReason)}
              icon={<DeleteIcon />}
              shape="square"
              size="small"
              variant="text"
              onClick={onRemove}
            />
          </Tooltip>
        </div>
      </header>
      <div className={classNames(
        'px-td-6 pb-td-6 pt-td-3 flex-none max-[620px]:px-td-5',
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
        blocked={waiting}
        connection={connection}
        framework={framework}
        panelNumber={number}
        previewId={previewId}
        refreshPrPackage={refreshKey === previewKey}
        run={run}
        themeMode={themeMode}
        version={version}
        onPrPackageLoaded={onPrPackageLoaded}
        onSettled={onSettled}
      />
    </article>
  );
};
