import { useRef, useState } from 'react';
import classNames from 'classnames';
import { ShareIcon } from 'tdesign-icons-react';
import { Button, Checkbox, Dialog, Loading, MessagePlugin, Tabs, Textarea } from 'tdesign-react';

import { createShareContent, ShareSizeError } from '@app/modules/share';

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
  const [content, setContent] = useState<ShareContent | null>(null);
  const [visible, setVisible] = useState(false);
  const [badgeStatus, setBadgeStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [includeSteps, setIncludeSteps] = useState(true);
  const [format, setFormat] = useState<'link' | 'markdown'>('link');

  const preparing = useRef(false);
  const copying = useRef(false);

  const text = format === 'markdown' ? content?.markdown : content?.url;

  async function share(include = true) {
    if (!snapshot || !current) return;
    if (preparing.current) return;

    preparing.current = true;
    try {
      let nextContent: ShareContent;

      try {
        nextContent = await createShareContent(include ? snapshot : current, environment, location.href);
      } catch (error) {
        if (!(error instanceof ShareSizeError && include && snapshot.recording && !visible)) throw error;

        nextContent = await createShareContent(current, environment, location.href);
        include = false;
        MessagePlugin.warning('带录制的链接过长，已排除操作记录。');
      }

      setIncludeSteps(include);
      setBadgeStatus('loading');
      setContent(nextContent);
      setFormat('link');
      setVisible(true);
    } catch (error) {
      MessagePlugin.error({ content: error instanceof Error ? error.message : '无法生成链接。', closeBtn: true });
    } finally {
      preparing.current = false;
    }
  }

  async function copy() {
    if (!text || preparing.current) return;
    if (copying.current) return;

    copying.current = true;
    try {
      await navigator.clipboard.writeText(text);
      MessagePlugin.success({ content: format === 'markdown' ? 'Markdown 徽章已复制' : '链接已复制', closeBtn: true });
    } catch {
      MessagePlugin.warning({ content: '无法写入剪贴板，请选中文本框内容手动复制。', closeBtn: true });
    } finally {
      copying.current = false;
    }
  }

  return (
    <>
      <Button disabled={!snapshot} icon={<ShareIcon />} variant="outline" onClick={() => share()}>分享</Button>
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
            <div className={classNames('share-dialog__badge', { 'share-dialog__badge--placeholder': badgeStatus !== 'ready' })}>
              {badgeStatus === 'loading' && <Loading size="small" />}
              {badgeStatus === 'error' && <span className="text-td-secondary">徽章加载失败</span>}
              <a className="flex-none" hidden={badgeStatus !== 'ready'} href={content.url} rel="noreferrer" target="_blank">
                <img
                  className="min-h-[20px] block"
                  alt={content.label}
                  referrerPolicy="no-referrer"
                  src={content.badgeUrl}
                  onError={() => setBadgeStatus('error')}
                  onLoad={() => setBadgeStatus('ready')}
                />
              </a>
            </div>
            {recordingIssue && (
              <p className="text-td-warning">
                {recordingIssue}
                ，本次分享不包含录制操作。恢复原配置或重新录制后可分享操作。
              </p>
            )}
            {snapshot?.recording && (
              <Checkbox checked={includeSteps} onChange={checked => share(Boolean(checked))}>
                包含录制操作及普通输入内容，请确认没有隐私信息
              </Checkbox>
            )}
            <Tabs
              value={format}
              onChange={value => setFormat(value === 'markdown' ? 'markdown' : 'link')}
            >
              <Tabs.TabPanel label="链接" value="link" />
              <Tabs.TabPanel label="Markdown 徽章" value="markdown" />
            </Tabs>
            <Textarea
              autosize={{ minRows: 4, maxRows: 6 }}
              readOnly
              value={text}
              onFocus={(_, { e }) => e.currentTarget.select()}
            />
            <div className="mt-td-6 flex flex-wrap gap-td-4 items-center justify-end">
              <p className="flex-[1_1_240px] text-td-secondary">
                {format === 'markdown' ? '粘贴到支持 Markdown 图片的地方，徽章将链接到本次分享' : '链接包含本次分享的源码、版本和配置'}
              </p>
              <Button onClick={copy}>
                {format === 'markdown' ? '复制 Markdown' : '复制链接'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
};
