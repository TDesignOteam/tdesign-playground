import { useCallback, useMemo, useState } from 'react';
import classNames from 'classnames';
import { CloseIcon, DeleteIcon, JumpIcon } from 'tdesign-icons-react';
import { Button, Link, MessagePlugin, Select, Tooltip } from 'tdesign-react';

import { MAX_EXTENSIONS, parseExtension, RUNTIMES, toggleExtension } from '../../../../../../common';
import { usePlayground } from '../../../../../context';
import { useWorkspaceVersions } from '../../../../../store/workspace';
import { compareReleases, formatPkgLabel, isPkg, isRelease, versionLink } from '../../../utils';
import { PkgInput } from './PkgInput';

import type { FC } from 'react';
import type { VersionChange } from '../../../../workspace/types';

import './index.less';

interface Props {
  extensions?: string[];
  frozen: boolean;
  prNumber?: number;
  recording: boolean;
  runtimeVersion?: string;
  version: string;
  onSelect: (change: VersionChange) => void;
}

export const VersionSelect: FC<Props> = ({ extensions, frozen, prNumber, recording, runtimeVersion, version, onSelect }) => {
  const { name } = usePlayground();
  const {
    catalog,
    environment,
    packages,
    panels,
    review,
    runtimeCatalog,
    addPkg,
    removePkg,
    requestCatalog,
    requestRuntimeCatalog,
  } = useWorkspaceVersions();
  const mainLink = versionLink(version, environment, review, prNumber);
  const runtime = RUNTIMES[environment.framework];
  const selectedRuntime = runtimeVersion ?? runtime.version;
  const runtimeLink = {
    href: `https://www.npmjs.com/package/${runtime.package}/v/${selectedRuntime}`,
    label: runtime.package + ' ' + selectedRuntime,
  };

  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(false);

  const selectPackage = useCallback((value: unknown) => {
    if (typeof value !== 'string' || value === version) return;

    const item = parseExtension(value, environment);

    if (!item) {
      onSelect({ version: value });
      return;
    }

    const next = toggleExtension(extensions ?? [], value, environment);

    if (next.length > MAX_EXTENSIONS) {
      MessagePlugin.error('每个面板最多可选 ' + MAX_EXTENSIONS + ' 个扩展包。');
      return;
    }

    onSelect({ extensions: next });
  }, [extensions, environment, onSelect, version]);

  const runtimeOptions = useMemo(() => {
    const values = new Set(runtimeCatalog?.releases ?? []);
    values.add(runtime.version);
    values.add(selectedRuntime);
    return [...values].sort((a, b) => compareReleases(b, a)).map(value => ({ label: value, value }));
  }, [runtime, runtimeCatalog, selectedRuntime]);

  function selectRuntime(value: unknown) {
    if (typeof value !== 'string' || value === selectedRuntime) return;

    onSelect({ runtimeVersion: value === runtime.version ? undefined : value });
  }

  const options = useMemo(() => {
    const availablePackages = new Set([...packages, ...(extensions ?? [])]);
    if (isPkg(version, environment)) availablePackages.add(version);
    const selectedReleases = panels
      .map(panel => panel.version)
      .filter(isRelease);
    const releases = new Set([...(catalog?.releases ?? []), ...selectedReleases]);

    const pinned = new Set<string>();

    if (review) {
      for (const sha of [review.headSha, review.baseSha]) {
        pinned.add(`https://pkg.pr.new/${review.repo}/${environment.packageName}@${sha}`);
      }

      if (catalog) pinned.add(catalog.latest);
    }

    const groups = new Map<string, { label: string; value: string }[]>();
    const main = new Set(pinned);

    for (const value of availablePackages) {
      const item = parseExtension(value, environment);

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
      const label = extension ? extension.name + ' · ' + extension.label : formatPkgLabel(value, environment, review, value === version ? prNumber : undefined);
      if (pinned.has(value) || !availablePackages.has(value)) return { label, value };

      const active = extensions?.includes(value);

      return {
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
                if (value === version && !catalog?.releases.includes(value)) {
                  onSelect({ version: catalog?.latest ?? environment.version });
                }
              }}
            />
          </span>
        ),
        label,
        value,
      };
    }

    const versions = Array.from(main, value => option(value));
    if (!groups.size) return versions;
    return [
      ...Array.from(groups, ([group, children]) => ({ children, group })),
      { children: versions, group: environment.packageName },
    ];
  }, [catalog, extensions, environment, packages, panels, review, version, prNumber, removePkg, onSelect, selectPackage]);

  function updateVisibility(next: boolean) {
    if (next) {
      requestCatalog();
    } else {
      setSearch('');
    }

    setVisible(next);
  }

  return (
    <div ref={(node) => { if (node) node.inert = frozen && !recording; }} className={classNames('version-select', { 'version-select--open': visible })}>
      <div className="version-select__fields">
        <div className="version-select__field">
          <label className="version-select__label">
            <span>{name}</span>
            <Select
              className="version-select__version"
              disabled={frozen && !recording}
              empty={recording ? '录制期间仅可导入，结束后可切换版本' : undefined}
              filterable
              inputProps={{ inputClass: 'version-select__input' }}
              inputValue={search}
              options={recording ? [] : options}
              panelTopContent={(
                <PkgInput
                  key={version}
                  environment={environment}
                  onEscape={() => updateVisibility(false)}
                  onImport={(source) => {
                    addPkg(source);
                    setSearch('');
                    if (recording) MessagePlugin.success('已导入，录制结束后可选用');
                  }}
                />
              )}
              popupProps={{ destroyOnClose: true, overlayClassName: 'version-select__popup', updateScrollTop: (content) => { content.scrollTop = 0; } }}
              popupVisible={visible}
              size="small"
              value={version}
              onChange={frozen ? undefined : selectPackage}
              onInputChange={setSearch}
              onPopupVisibleChange={updateVisibility}
            />
          </label>
          {mainLink
            ? (
                <Tooltip content={mainLink.label}>
                  <Link className="version-select__link" href={mainLink.href} size="small" target="_blank" theme="primary">
                    <JumpIcon />
                  </Link>
                </Tooltip>
              )
            : <span className="version-select__link" />}
        </div>
        <div className="version-select__field">
          <label className="version-select__label">
            <span>{runtime.label}</span>
            <Select
              className="version-select__runtime"
              disabled={frozen}
              filterable
              inputProps={{ inputClass: 'version-select__input' }}
              options={runtimeOptions}
              popupProps={{ destroyOnClose: true, overlayClassName: 'version-select__popup', updateScrollTop: (content) => { content.scrollTop = 0; } }}
              size="small"
              value={selectedRuntime}
              onChange={selectRuntime}
              onPopupVisibleChange={(next) => { if (next) requestRuntimeCatalog(); }}
            />
          </label>
          <Tooltip content={runtimeLink.label}>
            <Link className="version-select__link" href={runtimeLink.href} size="small" target="_blank" theme="primary">
              <JumpIcon />
            </Link>
          </Tooltip>
        </div>
      </div>
      <div className="version-select__links">
        {extensions?.length
          ? (
              <div className="version-select__dependencies" data-preview-dependencies>
                <span>扩展</span>
                <div className="version-select__items">
                  {extensions.map((source) => {
                    const item = parseExtension(source, environment);

                    return item && (
                      <span key={item.name} className="version-select__extension">
                        <Link className="min-w-0" href={item.href} size="small" suffixIcon={<JumpIcon />} target="_blank" theme="primary">
                          <span className="truncate" title={item.name}>{item.title + ' ' + item.label}</span>
                        </Link>
                        <Button
                          className="version-select__remove"
                          disabled={frozen}
                          icon={<CloseIcon size="1em" />}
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
            )
          : null}
      </div>
    </div>
  );
};
