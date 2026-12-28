import { useRef, useState } from 'react';
import { ShareIcon } from 'tdesign-icons-react';
import { Button, Checkbox, Dialog, MessagePlugin, Tabs, Textarea, Tooltip } from 'tdesign-react';

import { usePlayground } from '../../../../../context';
import { createShareContent, panelLimitMessage, ShareSizeError } from '../../../../share';

import type { FC } from 'react';
import type { Environment } from '../../../../../../common/config';
import type { ShareContent, ShareSnapshot } from '../../../../share';

import './index.less';

interface Props {
  current?: ShareSnapshot;
  environment: Environment;
  recordingIssue?: string;
  selected?: ShareSnapshot;
  snapshot?: ShareSnapshot;
}

interface ShareDialog {
  content: ShareContent;
  includeSteps: boolean;
  options: Props;
  pinVersions: boolean;
}

export const ShareButton: FC<Props> = (props) => {
  const limit = panelLimitMessage(props.snapshot?.panels.length ?? 0);

  const { name } = usePlayground();
  const [dialog, setDialog] = useState<ShareDialog>();
  const [visible, setVisible] = useState(false);
  const [format, setFormat] = useState<'link' | 'markdown'>('link');

  const [badgeMissing, setBadgeMissing] = useState(false);
  const [preparing, setPreparing] = useState(false);

  const copying = useRef(false);

  const content = dialog?.content;
  const markdown = badgeMissing && content ? '[Open in Playground](' + content.url + ')' : content?.markdown;
  const text = format === 'markdown' ? markdown : content?.url;

  async function share(options: Props, include = Boolean(options.snapshot?.recording), pin = true) {
    const { current, environment, selected, snapshot } = options;
    if (!snapshot || !current) return;
    if (preparing) return;

    setPreparing(true);
    try {
      let nextContent: ShareContent;
      const plain = !pin && selected ? selected : current;

      try {
        nextContent = await createShareContent(include ? snapshot : plain, environment, location.href, name);
      } catch (error) {
        if (!(error instanceof ShareSizeError && include && snapshot.recording && !visible)) {
          throw error;
        }

        nextContent = await createShareContent(current, environment, location.href, name);
        include = false;
        MessagePlugin.warning('链接过长，已省略录制');
      }

      // 弹窗内切换选项沿用打开时的快照，防止加载中的依赖改变链接含义
      setDialog({
        content: nextContent,
        includeSteps: include,
        options,
        pinVersions: pin,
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
          onClick={() => share(props)}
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
            {dialog.options.recordingIssue && (
              <p className="text-td-warning">
                仅分享源码和配置，
                {dialog.options.recordingIssue}
              </p>
            )}
            {dialog.options.snapshot?.recording && (
              <Checkbox
                checked={dialog.includeSteps}
                onChange={checked => share(dialog.options, Boolean(checked))}
              >
                附带录制
              </Checkbox>
            )}
            {dialog.options.selected && !dialog.includeSteps && (
              <Checkbox
                checked={dialog.pinVersions}
                onChange={checked => share(dialog.options, false, Boolean(checked))}
              >
                固定实际运行版本
              </Checkbox>
            )}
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
