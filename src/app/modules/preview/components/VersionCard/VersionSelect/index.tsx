import { useMemo, useState } from 'react';
import classNames from 'classnames';
import { Select } from 'tdesign-react';

import { useWorkspaceVersions } from '@app/store/workspace';

import { formatPkgLabel, isPkg, isRelease, resolveVersion } from '../../../utils';
import { PkgInput } from './PkgInput';

import type { FC } from 'react';

import './index.less';

interface Props {
  version: string;
  onSelect: (source: string) => void;
}

export const VersionSelect: FC<Props> = ({ version, onSelect }) => {
  const { catalog, framework, packages, panels, review, requestCatalog } = useWorkspaceVersions();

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

    const pinned = new Set<string>();

    if (review) {
      for (const sha of [review.headSha, review.baseSha]) {
        pinned.add(`https://pkg.pr.new/${review.repo}/${review.repo.split('/')[1]}@${sha}`);
      }

      if (catalog) pinned.add(catalog.latest);
    }
    return Array.from(new Set([...pinned, ...availablePackages, ...releases]), value => ({
      value,
      label: review && value === catalog?.latest ? `最新稳定版 · ${value}` : formatPkgLabel(value, framework, review),
    }));
  }, [catalog, framework, packages, panels, review, version]);

  function updateVisibility(next: boolean) {
    if (next) requestCatalog();
    setVisible(next);
    if (!next) setSearch('');
  }

  function importPackage(source: string) {
    updateVisibility(false);
    onSelect(source);
  }

  return (
    <div className={classNames('version-select', { 'version-select--open': visible })}>
      <label className="version-select__field">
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
