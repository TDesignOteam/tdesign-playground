import { useMemo, useState } from 'react';
import classNames from 'classnames';
import { Select } from 'tdesign-react';

import { useWorkspaceVersions } from '../../../../../store/workspace';
import { formatPkgLabel, isPrPkg, isRelease, resolveVersion } from '../../../utils';
import { PkgInput } from './PkgInput';

import styles from './index.module.css';

import type { FC } from 'react';

interface Props {
  version: string;
  onSelect: (source: string) => void;
}

export const VersionSelect: FC<Props> = ({ version, onSelect }) => {
  const { catalog, framework, packages, panels } = useWorkspaceVersions();

  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');

  const options = useMemo(() => {
    const availablePackages = isPrPkg(version, framework) && !packages.includes(version)
      ? [version, ...packages]
      : packages;
    const selectedReleases = panels
      .map(panel => resolveVersion(panel.version, catalog?.latest))
      .filter(isRelease);
    const releases = new Set([...(catalog?.releases ?? []), ...selectedReleases]);

    return [
      ...availablePackages.map(source => ({ value: source, label: formatPkgLabel(source, framework) })),
      ...Array.from(releases, release => ({ value: release, label: release })),
    ];
  }, [catalog, framework, packages, panels, version]);

  function updateVisibility(next: boolean) {
    setVisible(next);
    if (!next) setSearch('');
  }

  function importPackage(source: string) {
    updateVisibility(false);
    onSelect(source);
  }

  return (
    <div className={classNames(
      'px-td-6 py-td-5 flex-none max-[620px]:px-td-5',
      'border-b border-b-solid border-td-stroke',
    )}
    >
      <label className={styles.field}>
        <span>版本</span>
        <Select
          className={visible ? styles.versionMenuOpen : undefined}
          filterable
          inputProps={{ inputClass: styles.versionInput }}
          inputValue={search}
          options={options}
          panelTopContent={(
            <PkgInput
              key={version}
              framework={framework}
              onApply={importPackage}
              onEscape={() => updateVisibility(false)}
            />
          )}
          popupProps={{ destroyOnClose: true, updateScrollTop: (content) => { content.scrollTop = 0; } }}
          popupVisible={visible}
          size="small"
          value={version}
          onChange={(value) => { if (typeof value === 'string' && value !== version) onSelect(value); }}
          onInputChange={setSearch}
          onPopupVisibleChange={updateVisibility}
        />
      </label>
    </div>
  );
};
