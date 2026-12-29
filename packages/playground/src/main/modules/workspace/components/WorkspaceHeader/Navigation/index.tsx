import { useState } from 'react';
import { JumpIcon } from 'tdesign-icons-react';
import { Button, Dialog, Link, MessagePlugin, Select, Tag, Tooltip } from 'tdesign-react';

import { usePlayground } from '../../../../../context';
import { hasWorkspaceChanges } from '../../../../../navigation';
import { useWorkspaceHeader } from '../../../../../store/workspace';
import { panelPullRequests } from '../../../../preview/utils';
import { createShareUrl, panelLimitMessage } from '../../../../share';

import type { FC } from 'react';
import type { Framework } from '../../../../../../common/framework';
import type { ShareSnapshot } from '../../../../share';

import './index.less';

interface Props {
  blocked: boolean;
  snapshot?: ShareSnapshot;
}

export const Navigation: FC<Props> = ({ blocked, snapshot }) => {
  const limit = panelLimitMessage(snapshot?.panels.length ?? 0);

  const { environments, examples, logo, name, switchFramework } = usePlayground();

  const { environment, packages, panels, phase, recording, review } = useWorkspaceHeader();
  const { exampleFile, framework } = environment;

  const [pending, setPending] = useState<Framework>();

  const pullRequests = panelPullRequests(panels, environment, review);
  const links = review ? [review, ...pullRequests] : pullRequests;

  function requestNavigation(destination: Framework) {
    if (phase || destination === framework) return;

    if (blocked || recording || hasWorkspaceChanges(snapshot, environment, examples[exampleFile].source)) {
      setPending(destination);
    } else {
      switchFramework(destination, packages);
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
        <div className="workspace-header__brand">
          <img
            className="flex-none block"
            alt={name}
            height={28}
            src={logo}
            width={28}
          />
          <h1 className="text-td-title-xl font-semibold text-td-primary">
            {name}
            {' '}
            Playground
          </h1>
        </div>
        <div className="workspace-header__framework-field">
          {environments.length === 1
            ? <Tag variant="light">{framework}</Tag>
            : (
                <Select
                  className="framework-select"
                  disabled={Boolean(phase)}
                  inputProps={{
                    borderless: true,
                    inputClass: 'framework-select__input',
                  }}
                  options={environments.map(env => ({
                    label: env.framework,
                    value: env.framework,
                  }))}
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
        </div>
        {links.length > 0 && (
          <div className="workspace-header__reviews">
            {links.map(pr => (
              <Tooltip
                key={`${pr.repo}#${pr.number}`}
                content={pr === review
                  ? (
                      <div>
                        <div>{review.repo}</div>
                        <div>{review.title}</div>
                        <div>{`${review.base} · ${review.baseSha.slice(0, 7)} ← PR · ${review.headSha.slice(0, 7)}`}</div>
                      </div>
                    )
                  : null}
                placement="bottom"
              >
                <Link
                  className="workspace-header__review-link"
                  hover="color"
                  href={`https://github.com/${pr.repo}/pull/${pr.number}`}
                  suffixIcon={<JumpIcon />}
                  target="_blank"
                >
                  {`PR #${pr.number}`}
                </Link>
              </Tooltip>
            ))}
          </div>
        )}
      </div>
      {pending && (
        <Dialog
          confirmBtn="确认切换"
          header={'切换到 ' + pending + '？'}
          placement="center"
          visible
          width="min(420px, calc(100vw - 32px))"
          onClose={() => setPending(undefined)}
          onConfirm={() => switchFramework(pending, packages)}
        >
          切换后将加载默认示例，重置当前源码、预览面板和已选依赖。
          {recording && snapshot && !snapshot.recording && <p>本次仅分享源码和配置，不包含录制操作。</p>}
          {!limit && snapshot?.recording && <p>链接包含录制的操作和普通输入内容。</p>}
          {snapshot && (
            <div className="mt-td-4">
              {limit ?? (
                <Button
                  size="small"
                  variant="outline"
                  onClick={copy}
                >
                  复制分享链接
                </Button>
              )}
            </div>
          )}
        </Dialog>
      )}
    </>
  );
};
