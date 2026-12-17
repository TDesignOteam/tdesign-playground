import { useCallback, useMemo, useState } from 'react';
import classNames from 'classnames';
import { CloseIcon, DeleteIcon, JumpIcon } from 'tdesign-icons-react';
import { Button, Link, MessagePlugin, Select } from 'tdesign-react';

import { useWorkspaceVersions } from '@app/store/workspace';
import { BUILTIN } from '@common/builtin';
import { MAX_EXTENSIONS, parseExtension, toggleExtension } from '@common/extensions';
import { libraryPackage } from '@common/framework';

import { formatPkgLabel, isPkg, isRelease, resolveVersion } from '../../../utils';
import { PkgInput } from './PkgInput';

import type { FC } from 'react';
import type { VersionChange } from '@app/store/workspace';

import './index.less';

interface Props {
  extensions?: string[];
  version: string;
  onSelect: (change: VersionChange) => void;
}

export const VersionSelect: FC<Props> = ({ extensions, version, onSelect }) => {
  const { catalog, framework, packages, panels, review, requestCatalog, addPkg, removePkg } = useWorkspaceVersions();

  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');

  const selectPackage = useCallback((value: unknown) => {
    if (typeof value !== 'string' || value === version) return;

    const item = parseExtension(value, framework);
    if (!item) return onSelect({ version: value });

    const next = toggleExtension(extensions ?? [], value, framework);

    if (next.length > MAX_EXTENSIONS) {
      MessagePlugin.error('每个面板最多可选 ' + MAX_EXTENSIONS + ' 个扩展包。');
      return;
    }

    onSelect({ extensions: next });
  }, [extensions, framework, onSelect, version]);

  const options = useMemo(() => {
    const availablePackages = new Set([...packages, ...(extensions ?? [])]);
    if (isPkg(version, framework)) availablePackages.add(version);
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

    const groups = new Map<string, { label: string; value: string }[]>();
    const main = new Set(pinned);

    for (const value of availablePackages) {
      const item = parseExtension(value, framework);

      if (!item) {
        main.add(value);
        continue;
      }

      const group = groups.get(item.name) ?? [];
      group.push(option(value, item));
      groups.set(item.name, group);
    }

    releases.forEach(value => main.add(value));

    function option(value: string, extension?: ReturnType<typeof parseExtension>) {
      if (review && value === catalog?.latest) return { value, label: '最新稳定版 · ' + value };

      const label = extension ? extension.name + ' · ' + extension.label : formatPkgLabel(value, framework, review);
      if (pinned.has(value) || !availablePackages.has(value)) return { value, label };

      const active = extensions?.includes(value);

      return {
        value,
        label,
        className: active ? 't-is-selected' : undefined,
        content: (
          <span className="flex gap-td-2 w-full items-center">
            <span className="flex-1 truncate" title={value}>{extension?.label ?? label}</span>
            <Button
              icon={active ? <CloseIcon /> : <DeleteIcon />}
              shape="circle"
              size="small"
              title={active ? '取消选中' : '移除导入'}
              variant="text"
              onClick={(event) => {
                event.stopPropagation();
                if (active) return selectPackage(value);

                removePkg(value);
                if (value === version && !catalog?.releases.includes(value)) onSelect({ version: catalog?.latest ?? BUILTIN[framework] });
              }}
            />
          </span>
        ),
      };
    }

    const versions = Array.from(main, value => option(value));
    if (!groups.size) return versions;
    return [
      ...Array.from(groups, ([group, children]) => ({ group, children })),
      { group: libraryPackage(framework), children: versions },
    ];
  }, [catalog, extensions, framework, packages, panels, review, version, removePkg, onSelect, selectPackage]);

  function updateVisibility(next: boolean) {
    if (next) requestCatalog();
    setVisible(next);
    if (!next) setSearch('');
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
              onEscape={() => updateVisibility(false)}
              onImport={(source) => {
                addPkg(source);
                setSearch('');
              }}
            />
          )}
          popupProps={{ overlayClassName: 'version-select__popup', destroyOnClose: true, updateScrollTop: (content) => { content.scrollTop = 0; } }}
          popupVisible={visible}
          size="small"
          value={version}
          onChange={selectPackage}
          onInputChange={setSearch}
          onPopupVisibleChange={updateVisibility}
        />
      </label>
      <div className="version-select__links">
        {!!extensions?.length && (
          <div className="version-select__dependencies">
            <span>依赖</span>
            <div className="flex flex-wrap gap-x-td-5 gap-y-td-2 min-w-0">
              {extensions.map((source) => {
                const item = parseExtension(source, framework);

                return item && (
                  <span key={item.name} className="flex min-w-0 items-center">
                    <Link className="min-w-0" href={item.href} size="small" suffixIcon={<JumpIcon />} target="_blank" theme="primary">
                      <span className="truncate" title={item.name}>{item.title + ' ' + item.label}</span>
                    </Link>
                    <Button
                      icon={<CloseIcon />}
                      shape="circle"
                      size="small"
                      title="取消选中"
                      variant="text"
                      onClick={() => selectPackage(source)}
                    />
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
