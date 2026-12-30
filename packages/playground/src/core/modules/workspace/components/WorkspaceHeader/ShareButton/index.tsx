import { useRef, useState } from 'react';
import { ShareIcon } from 'tdesign-icons-react';
import { Button, Dialog, MessagePlugin, Tabs, Textarea, Tooltip } from 'tdesign-react';

import { usePlayground } from '@playground/core/context';
import { createShareContent, panelLimitMessage, pinnedVersionMessage, ShareSizeError } from '@playground/core/modules/share';

import { ShareOption } from './ShareOption';

import type { FC } from 'react';
import type { Environment } from '@playground/common/config';
import type { ShareContent, ShareSnapshot } from '@playground/core/modules/share';

import './index.less';

interface Props {
  current?: ShareSnapshot;
  environment: Environment;
  recordingIssue?: string;
  selected?: ShareSnapshot;
  snapshot?: ShareSnapshot;
}

interface ShareOptions {
  includeSteps: boolean;
  pinVersions: boolean;
}

interface ShareDialog {
  content: ShareContent;
  options: ShareOptions;
  source: Props;
}

export const ShareButton: FC<Props> = (props) => {
  const { name } = usePlayground();

  const [dialog, setDialog] = useState<ShareDialog>();
  const [format, setFormat] = useState<'link' | 'markdown'>('link');
  const [visible, setVisible] = useState(false);

  const [badgeMissing, setBadgeMissing] = useState(false);
  const [preparing, setPreparing] = useState(false);

  const copying = useRef(false);

  const limit = panelLimitMessage(props.snapshot?.panels.length ?? 0);
  const versionHelp = dialog?.source.selected && dialog.source.current
    && pinnedVersionMessage(dialog.source.selected.panels, dialog.source.current.panels, dialog.source.environment);

  const content = dialog?.content;
  const markdown = badgeMissing && content ? '[Open in Playground](' + content.url + ')' : content?.markdown;
  const text = format === 'markdown' ? markdown : content?.url;

  async function share(source: Props, options: ShareOptions) {
    const { current, environment, selected, snapshot } = source;
    if (!snapshot || !current) return;
    if (preparing) return;

    setPreparing(true);
    try {
      let nextContent: ShareContent;
      const plain = !options.pinVersions && selected ? selected : current;

      try {
        nextContent = await createShareContent(options.includeSteps ? snapshot : plain, environment, location.href, name);
      } catch (error) {
        if (!(error instanceof ShareSizeError && options.includeSteps && snapshot.recording && !visible)) {
          throw error;
        }

        nextContent = await createShareContent(current, environment, location.href, name);
        options = {
          ...options,
          includeSteps: false,
        };
        MessagePlugin.warning('链接过长，已省略录制');
      }

      setDialog({
        content: nextContent,
        options,
        source,
      });
      if (!visible) {
        setFormat('link');
        setVisible(true);
      }
    } catch (error) {
      MessagePlugin.error({
        closeBtn: true,
        content: error instanceof Error ? error.message : '无法生成链接。',
      });
    } finally {
      setPreparing(false);
    }
  }

  function update(patch: Partial<ShareOptions>) {
    // 沿用打开弹窗时的快照，防止加载中的依赖改变链接含义
    if (dialog) {
      return share(dialog.source, {
        ...dialog.options,
        ...patch,
      });
    }
  }

  async function copy() {
    if (!text || preparing) return;
    if (copying.current) return;

    copying.current = true;
    try {
      await navigator.clipboard.writeText(text);
      MessagePlugin.success({
        closeBtn: true,
        content: format === 'markdown' ? 'Markdown 已复制' : '链接已复制',
      });
    } catch {
      MessagePlugin.warning({
        closeBtn: true,
        content: '复制失败，请手动复制',
      });
    } finally {
      copying.current = false;
    }
  }

  return (
    <>
      <Tooltip content={limit}>
        <Button
          disabled={!props.snapshot || preparing || Boolean(limit)}
          icon={<ShareIcon />}
          tag="button"
          variant="outline"
          onClick={() => share(props, {
            includeSteps: Boolean(props.snapshot?.recording),
            pinVersions: true,
          })}
        >
          分享
        </Button>
      </Tooltip>
      <Dialog
        destroyOnClose
        footer={false}
        header="分享"
        placement="center"
        visible={visible}
        width="min(640px, calc(100vw - 32px))"
        onClose={() => setVisible(false)}
        // 退场动画结束后再释放分享内容
        onClosed={() => setDialog(undefined)}
      >
        {dialog && (
          <div className="flex flex-col gap-td-5">
            {!badgeMissing && (
              <div className="share-dialog__badge">
                <a
                  href={dialog.content.url}
                  rel="noreferrer"
                  target="_blank"
                >
                  <img
                    className="max-w-full block"
                    alt={dialog.content.label}
                    src={dialog.content.badgeUrl}
                    onError={() => setBadgeMissing(true)}
                  />
                </a>
              </div>
            )}
            <div className="flex flex-wrap gap-x-td-7 gap-y-td-4 empty:hidden">
              {(dialog.source.snapshot?.recording || dialog.source.recordingIssue) && (
                <ShareOption
                  checked={dialog.options.includeSteps}
                  disabled={Boolean(dialog.source.recordingIssue)}
                  help={dialog.source.recordingIssue}
                  helpLabel="无法附带录制的原因"
                  label="附带录制"
                  onChange={includeSteps => update({ includeSteps })}
                />
              )}
              {dialog.source.selected && !dialog.options.includeSteps && (
                <ShareOption
                  checked={dialog.options.pinVersions}
                  help={versionHelp}
                  helpLabel="固定依赖版本说明"
                  label="固定依赖版本"
                  onChange={pinVersions => update({ pinVersions })}
                />
              )}
            </div>
            <Tabs
              value={format}
              onChange={value => setFormat(value === 'markdown' ? 'markdown' : 'link')}
            >
              <Tabs.TabPanel
                label="链接"
                value="link"
              />
              <Tabs.TabPanel
                label={badgeMissing ? 'Markdown' : 'Markdown 徽章'}
                value="markdown"
              />
            </Tabs>
            <Textarea
              autosize={{
                maxRows: 6,
                minRows: 4,
              }}
              readOnly
              value={text}
              onFocus={(_, { e }) => e.currentTarget.select()}
            />
            <Button
              className="self-end"
              disabled={preparing}
              onClick={copy}
            >
              {format === 'markdown' ? '复制 Markdown' : '复制链接'}
            </Button>
          </div>
        )}
      </Dialog>
    </>
  );
};
