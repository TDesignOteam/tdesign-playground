import { useState } from 'react';
import { JumpIcon } from 'tdesign-icons-react';
import { Button, Dialog, Link, MessagePlugin, Select, Tag, Tooltip } from 'tdesign-react';

import { createShareUrl, panelLimitMessage } from '@app/modules/share';
import { hasWorkspaceChanges } from '@app/navigation';
import { useProject } from '@app/project';
import { useWorkspaceHeader } from '@app/store/workspace';
import { RUNTIMES } from '@common/framework';

import type { FC } from 'react';
import type { ShareSnapshot } from '@app/modules/share';
import type { Framework } from '@common/framework';

import './index.less';

type Destination = Framework | 'home';

interface Props {
  blocked: boolean;
  snapshot?: ShareSnapshot;
}

export const Navigation: FC<Props> = ({ blocked, snapshot }) => {
  const limit = panelLimitMessage(snapshot?.panels.length ?? 0);

  const { environments, examples, hasOtherImports, logo, name, switchFramework } = useProject();
  const { environment, packages, phase, recording, review } = useWorkspaceHeader();
  const { exampleFile, framework } = environment;

  const hasImports = packages.length > 0 || hasOtherImports;
  const home = import.meta.env.BASE_URL;

  const [pending, setPending] = useState<Destination>();

  function navigate(destination: Destination) {
    if (destination === 'home') return location.assign(home);

    switchFramework(destination, packages);
  }

  function requestNavigation(destination: Destination) {
    if (phase || destination === framework) return;

    const discardsImports = destination === 'home' && hasImports;

    if (discardsImports || blocked || recording || hasWorkspaceChanges(snapshot, environment, examples[exampleFile].source)) {
      setPending(destination);
    } else {
      navigate(destination);
    }
  }

  async function copy() {
    if (!snapshot) return;

    try {
      const url = await createShareUrl(snapshot, environment, location.href);
      await navigator.clipboard.writeText(url);
      MessagePlugin.success('分享链接已复制');
    } catch (error) {
      MessagePlugin.error(error instanceof Error ? error.message : '无法复制链接');
    }
  }

  return (
    <>
      <div className="workspace-header__context">
        <a
          className="workspace-header__brand"
          href={phase ? undefined : home}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

            event.preventDefault();
            requestNavigation('home');
          }}
        >
          <img className="flex-none block" alt={name} height={28} src={logo} width={28} />
          <h1 className="text-td-title-xl font-semibold text-td-primary">
            {name}
            {' '}
            Playground
          </h1>
        </a>
        <div className="workspace-header__framework-field">
          {environments.length === 1
            ? <Tag variant="light">{RUNTIMES[framework].label}</Tag>
            : (
                <Select
                  className="framework-select"
                  disabled={Boolean(phase)}
                  inputProps={{ borderless: true, inputClass: 'framework-select__input' }}
                  options={environments.map(env => ({ label: RUNTIMES[env.framework].label, value: env.framework }))}
                  popupProps={{
                    overlayInnerClassName: 'framework-select__options',
                    overlayInnerStyle: trigger => ({ width: trigger.getBoundingClientRect().width }),
                  }}
                  value={framework}
                  onChange={(value) => {
                    const next = environments.find(env => env.framework === value);
                    if (next) requestNavigation(next.framework);
                  }}
                />
              )}
          {review && (
            <Tooltip
              content={(
                <div>
                  <div>{review.repo}</div>
                  <div>{review.title}</div>
                  <div>{`${review.base} · ${review.baseSha.slice(0, 7)} ← PR · ${review.headSha.slice(0, 7)}`}</div>
                </div>
              )}
              placement="bottom"
            >
              <Link
                className="workspace-header__review-link"
                hover="color"
                href={`https://github.com/${review.repo}/pull/${review.number}`}
                suffixIcon={<JumpIcon />}
                target="_blank"
              >
                <span className="truncate">{`PR #${review.number}`}</span>
              </Link>
            </Tooltip>
          )}
        </div>
      </div>
      {pending && (
        <Dialog
          confirmBtn={pending === 'home' ? { content: '确认返回', theme: 'danger' } : '确认切换'}
          header={pending === 'home' ? '返回首页？' : '切换到 ' + RUNTIMES[pending].label + '？'}
          placement="center"
          theme={pending === 'home' ? 'warning' : 'default'}
          visible
          width="min(420px, calc(100vw - 32px))"
          onClose={() => setPending(undefined)}
          onConfirm={() => navigate(pending)}
        >
          {pending === 'home' ? '返回' : '切换'}
          后将加载默认示例，重置当前源码、预览面板和已选依赖。
          {pending === 'home' && hasImports && <p>各框架的导入列表也会清空，分享链接仅保留已选依赖。</p>}
          {recording && snapshot && !snapshot.recording && <p>本次仅分享源码和配置，不包含录制操作。</p>}
          {!limit && snapshot?.recording && <p>链接包含录制的操作和普通输入内容。</p>}
          {snapshot && (
            <div className="mt-td-4">
              {limit ?? <Button size="small" variant="outline" onClick={copy}>复制分享链接</Button>}
            </div>
          )}
        </Dialog>
      )}
    </>
  );
};
