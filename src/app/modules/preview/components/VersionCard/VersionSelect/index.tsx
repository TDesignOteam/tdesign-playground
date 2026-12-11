import { useMemo, useState } from 'react';
import classNames from 'classnames';
import { Select } from 'tdesign-react';

import { useWorkspaceVersions } from '../../../../../store/workspace';
import { formatPkgLabel, isPkg, isRelease, resolveVersion } from '../../../utils';
import { PkgInput } from './PkgInput';

import type { FC } from 'react';

import './index.less';

interface Props {
  version: string;
  onSelect: (source: string) => void;
}

export const VersionSelect: FC<Props> = ({ version, onSelect }) => {
  const { catalog, framework, packages, panels } = useWorkspaceVersions();

  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');

  const options = useMemo(() => {
    const availablePackages = isPkg(version, framework) && !packages.includes(version)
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
    <div className={classNames('version-select', { 'version-select--open': visible })}>
      <label className={classNames(
        'gap-td-3 grid grid-cols-[max-content_minmax(0,1fr)] min-w-0 items-center',
        'text-td-body-sm text-td-secondary',
      )}
      >
        <span>版本</span>
        <Select
          filterable
          inputProps={{ inputClass: 'version-select__input' }}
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
