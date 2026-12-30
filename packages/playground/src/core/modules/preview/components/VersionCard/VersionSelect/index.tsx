import { useCallback, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { CloseIcon, DeleteIcon, JumpIcon } from 'tdesign-icons-react';
import { Button, Link, Loading, MessagePlugin, Select } from 'tdesign-react';

import { MAX_EXTENSIONS, parseExtension, toggleExtension } from '@playground/common/extensions';
import { RUNTIMES } from '@playground/common/framework';
import { usePlayground } from '@playground/core/context';
import { useWorkspaceVersions } from '@playground/core/store/workspace';

import { loadCatalog } from '../../../services/catalog';
import { compareReleases, formatPkgLabel, isLibraryRelease, isPkg, isRuntimePair, isSupportedRuntime, pairedVersion, runtimeVariant, versionLink } from '../../../utils';
import { PkgInput } from './PkgInput';

import type { FC } from 'react';
import type { PanelConfig, VersionChange } from '@playground/core/modules/workspace/types';

import './index.less';

interface Props extends Pick<PanelConfig, 'extensions' | 'prNumber' | 'runtimeVersion' | 'version'> {
  frozen: boolean;
  onSelect: (change: VersionChange) => void;
}

// Select 的 loading 会替换选项，改在列表底部提示，保留已导入的依赖和本地版本
const LOADING_PROPS = {
  empty: <></>,
  panelBottomContent: (
    <div className="py-td-4 flex justify-center">
      <Loading
        size="small"
        text={<span className="text-td-body-sm ms-td-3 text-td-secondary">正在加载版本列表</span>}
      />
    </div>
  ),
};

export const VersionSelect: FC<Props> = ({ extensions, frozen, prNumber, runtimeVersion, version, onSelect }) => {
  const { name } = usePlayground();
  const {
    catalog,
    catalogLoading,
    environment,
    packages,
    panels,
    review,
    runtimeCatalog,
    runtimeLoading,
    addPkg,
    removePkg,
    requestCatalog,
    requestRuntimeCatalog,
  } = useWorkspaceVersions();

  const runtime = RUNTIMES[environment.framework];
  const selectedRuntime = runtimeVersion ?? runtime.version;

  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(false);

  const selectionId = useRef(0);

  const selectPackage = useCallback((value: unknown) => {
    selectionId.current++;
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

  const mainLink = versionLink(version, environment, review, prNumber);

  const libraryOptions = useMemo(() => {
    const availablePackages = new Set([...packages, ...(extensions ?? [])]);
    if (isPkg(version, environment)) availablePackages.add(version);

    const selectedReleases = panels
      .map(panel => panel.version)
      .filter(value => isLibraryRelease(value, environment));
    const releases = new Set([...(catalog?.releases ?? []), ...selectedReleases]);

    const pinned = new Set<string>();

    if (review) {
      for (const sha of [review.headSha, review.baseSha]) {
        pinned.add(`https://pkg.pr.new/${review.repo}/${environment.packageName}@${sha}`);
      }

      if (catalog) pinned.add(catalog.latest);
    }

    const groups = new Map<string, {
      label: string;
      value: string;
    }[]>();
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

      if (pinned.has(value) || !availablePackages.has(value)) {
        return {
          label,
          value,
        };
      }

      const active = extensions?.includes(value);

      return {
        className: active ? 't-is-selected' : undefined,
        content: (
          <span className="flex gap-td-2 w-full items-center">
            <span
              className="flex-1 truncate"
              title={value}
            >
              {extension?.label ?? label}
            </span>
            <Button
              className="version-select__remove"
              icon={active ? <CloseIcon size="1em" /> : <DeleteIcon size="1em" />}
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

    const versions = [...main]
      .filter(value => !isLibraryRelease(value, environment) || isRuntimePair(value, selectedRuntime, environment))
      .map(value => option(value));
    if (!groups.size) return versions;
    return [
      ...Array.from(groups, ([group, children]) => ({
        children,
        group,
      })),
      {
        children: versions,
        group: environment.packageName,
      },
    ];
  }, [catalog, extensions, environment, packages, panels, review, selectedRuntime, version, prNumber, removePkg, onSelect, selectPackage]);

  const runtimeName = runtime.package[0].toUpperCase() + runtime.package.slice(1);
  const runtimeHref = `https://www.npmjs.com/package/${runtime.package}/v/${selectedRuntime}`;

  const runtimeOptions = useMemo(() => {
    const values = new Set(runtimeCatalog?.releases ?? []);
    values.add(runtime.version);
    values.add(selectedRuntime);
    return [...values].filter(value => isSupportedRuntime(value, environment)).sort((a, b) => compareReleases(b, a)).map(value => ({
      label: value,
      value,
    }));
  }, [environment, runtime, runtimeCatalog, selectedRuntime]);

  async function selectRuntime(value: unknown) {
    const id = ++selectionId.current;
    if (typeof value !== 'string' || value === selectedRuntime) return;

    if (runtimeVariant(value, environment)?.suffix === runtimeVariant(selectedRuntime, environment)?.suffix) {
      onSelect({ runtimeVersion: value === runtime.version ? undefined : value });
      return;
    }

    try {
      const available = catalog ?? await loadCatalog(environment);
      if (id !== selectionId.current) return;

      const paired = pairedVersion(version, value, available.releases, environment);
      if (!paired) throw new Error('没有兼容的主库版本');
      onSelect({
        runtimeVersion: value === runtime.version ? undefined : value,
        version: paired,
      });
    } catch (error) {
      if (id !== selectionId.current) return;

      MessagePlugin.error(error instanceof Error ? error.message : String(error));
    }
  }

  function updateVisibility(next: boolean) {
    if (next) {
      requestCatalog();
    } else {
      setSearch('');
    }

    setVisible(next);
  }

  return (
    <div
      ref={(node) => { if (node) node.inert = frozen; }}
      className={classNames('version-select', { 'version-select--open': visible })}
    >
      <div className="version-select__fields">
        <div className="version-select__field">
          <label className="version-select__label">
            <span>{name}</span>
            <Select
              {...catalogLoading && LOADING_PROPS}
              className="version-select__version"
              disabled={frozen}
              filterable
              inputProps={{ inputClass: 'version-select__input' }}
              inputValue={search}
              options={libraryOptions}
              panelTopContent={(
                <PkgInput
                  key={version}
                  environment={environment}
                  runtimeVersion={selectedRuntime}
                  onEscape={() => updateVisibility(false)}
                  onImport={(source) => {
                    addPkg(source);
                    setSearch('');
                  }}
                />
              )}
              popupProps={{
                destroyOnClose: true,
                overlayClassName: 'version-select__popup',
                updateScrollTop: (content) => { content.scrollTop = 0; },
              }}
              popupVisible={visible}
              size="small"
              value={version}
              onChange={selectPackage}
              onInputChange={setSearch}
              onPopupVisibleChange={updateVisibility}
            />
          </label>
          {mainLink
            ? (
                <Link
                  className="version-select__link"
                  hover="color"
                  href={mainLink.href}
                  size="small"
                  target="_blank"
                >
                  <JumpIcon />
                </Link>
              )
            : <span className="version-select__link" />}
        </div>
        <div className="version-select__field">
          <label className="version-select__label">
            <span>{runtimeName}</span>
            <Select
              {...runtimeLoading && LOADING_PROPS}
              className="version-select__runtime"
              disabled={frozen}
              filterable
              inputProps={{ inputClass: 'version-select__input' }}
              options={runtimeOptions}
              popupProps={{
                destroyOnClose: true,
                overlayClassName: 'version-select__popup',
                updateScrollTop: (content) => { content.scrollTop = 0; },
              }}
              size="small"
              value={selectedRuntime}
              onChange={selectRuntime}
              onPopupVisibleChange={(next) => { if (next) requestRuntimeCatalog(); }}
            />
          </label>
          <Link
            className="version-select__link"
            hover="color"
            href={runtimeHref}
            size="small"
            target="_blank"
          >
            <JumpIcon />
          </Link>
        </div>
      </div>
      <div className="version-select__links">
        {extensions?.length
          ? (
              <div
                className="version-select__dependencies"
                data-preview-dependencies
              >
                <span>扩展</span>
                <div className="version-select__items">
                  {extensions.map((source) => {
                    const item = parseExtension(source, environment);

                    return item && (
                      <span
                        key={item.name}
                        className="version-select__extension"
                      >
                        <Link
                          className="min-w-0"
                          href={item.href}
                          size="small"
                          suffixIcon={<JumpIcon />}
                          target="_blank"
                        >
                          <span
                            className="truncate"
                            title={item.name}
                          >
                            {item.title + ' ' + item.label}
                          </span>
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
