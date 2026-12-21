import { useRef, useState } from 'react';
import { ShareIcon } from 'tdesign-icons-react';
import { Button, Checkbox, Dialog, MessagePlugin, Tabs, Textarea, Tooltip } from 'tdesign-react';

import { createShareContent, panelLimitMessage, ShareSizeError } from '@app/modules/share';
import { useProject } from '@app/project';

import type { FC } from 'react';
import type { ShareContent, ShareSnapshot } from '@app/modules/share';
import type { Environment } from '@common/project';

import './index.less';

interface Props {
  current?: ShareSnapshot;
  environment: Environment;
  recordingIssue?: string;
  snapshot?: ShareSnapshot;
}

export const ShareButton: FC<Props> = ({ snapshot, current, recordingIssue, environment }) => {
  const { name } = useProject();
  const [content, setContent] = useState<ShareContent | null>(null);
  const [notice, setNotice] = useState<string>();
  const [visible, setVisible] = useState(false);
  const [includeSteps, setIncludeSteps] = useState(true);
  const [format, setFormat] = useState<'link' | 'markdown'>('link');

  const [preparing, setPreparing] = useState(false);
  const [badgeMissing, setBadgeMissing] = useState(false);
  const copying = useRef(false);

  const limit = panelLimitMessage(snapshot?.panels.length ?? 0);
  const markdown = badgeMissing && content ? '[Open in Playground](' + content.url + ')' : content?.markdown;
  const text = format === 'markdown' ? markdown : content?.url;

  async function share(include = true) {
    if (!snapshot || !current) return;
    if (preparing) return;

    setPreparing(true);
    try {
      let nextContent: ShareContent;

      try {
        nextContent = await createShareContent(include ? snapshot : current, environment, location.href, name);
      } catch (error) {
        if (!(error instanceof ShareSizeError && include && snapshot.recording && !visible)) throw error;

        nextContent = await createShareContent(current, environment, location.href, name);
        include = false;
        MessagePlugin.warning('带录制的链接过长，已排除操作记录。');
      }

      setNotice(recordingIssue);
      setIncludeSteps(include);
      setContent(nextContent);
      if (!visible) {
        setFormat('link');
        setVisible(true);
      }
    } catch (error) {
      MessagePlugin.error({ content: error instanceof Error ? error.message : '无法生成链接。', closeBtn: true });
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
      MessagePlugin.success({ content: format === 'markdown' ? 'Markdown 已复制' : '链接已复制', closeBtn: true });
    } catch {
      MessagePlugin.warning({ content: '无法写入剪贴板，请选中文本框内容手动复制。', closeBtn: true });
    } finally {
      copying.current = false;
    }
  }

  return (
    <>
      <Tooltip content={limit ?? (snapshot?.recording && '分享当前源码、配置和录制操作')}>
        <Button disabled={!snapshot || preparing || Boolean(limit)} icon={<ShareIcon />} tag="button" variant="outline" onClick={() => share()}>分享</Button>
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
        onClosed={() => setContent(null)}
      >
        {content && (
          <div className="flex flex-col gap-td-4">
            {!badgeMissing && (
              <div className="share-dialog__badge">
                <a href={content.url} rel="noreferrer" target="_blank">
                  <img className="max-w-full block" alt={content.label} src={content.badgeUrl} onError={() => setBadgeMissing(true)} />
                </a>
              </div>
            )}
            {notice && (
              <p className="text-td-warning">
                本次仅分享源码和配置。
                {notice}
              </p>
            )}
            {!notice && snapshot?.recording && (
              <Checkbox checked={includeSteps} onChange={checked => share(Boolean(checked))}>
                包含录制操作及普通输入内容
              </Checkbox>
            )}
            <Tabs
              value={format}
              onChange={value => setFormat(value === 'markdown' ? 'markdown' : 'link')}
            >
              <Tabs.TabPanel label="链接" value="link" />
              <Tabs.TabPanel label={badgeMissing ? 'Markdown' : 'Markdown 徽章'} value="markdown" />
            </Tabs>
            <Textarea
              autosize={{ minRows: 4, maxRows: 6 }}
              readOnly
              value={text}
              onFocus={(_, { e }) => e.currentTarget.select()}
            />
            <div className="mt-td-6 flex flex-wrap gap-td-4 items-center justify-end">
              <p className="flex-[1_1_240px] text-td-secondary">
                {format === 'markdown' ? '粘贴到支持 Markdown 的地方，点击即可打开本次分享' : '链接包含本次分享的源码、版本和配置'}
              </p>
              <Button disabled={preparing} onClick={copy}>
                {format === 'markdown' ? '复制 Markdown' : '复制链接'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
};
