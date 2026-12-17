import { createContext, useContext, useState } from 'react';
import { BookOpenIcon, CodeIcon, ContrastIcon, LayersIcon, LayoutIcon, LinkIcon, PlayCircleIcon, SecuredIcon, SwapIcon } from 'tdesign-icons-react';
import { Button, Collapse, Drawer } from 'tdesign-react';

import type { FC, PropsWithChildren } from 'react';

import './index.less';

const sections = {
  start: {
    title: '快速开始',
    icon: CodeIcon,
    body: (
      <ol>
        <li>从首页选择 Vue 3、Vue 2 或 React，打开对应模板。</li>
        <li>编辑源码后点击「重新运行」。各面板共用源码，可以分别选择组件库版本。</li>
        <li>点击左上角的 TDesign 标志返回首页切换框架。离开前可复制分享链接保存示例。</li>
      </ol>
    ),
  },
  versions: {
    title: '版本对比',
    icon: LayersIcon,
    body: '默认列表只显示当前框架的组件库。可输入包名@版本号、pkg.pr.new 链接或安装命令，导入主库、对应框架的图标包、Vue 3 或 React 的 Chat 包以及 @tdesign/*。导入后在列表中选中才对当前面板生效，每个包可独立切换版本。点击「重新运行」会刷新 PR 和 latest，固定版本与提交继续使用缓存。图标默认加载稳定版。Chat 和其他扩展包需手动选中。同组点击其他版本可切换，再次点击已选版本可取消选择。PR 示例还会列出目标分支和当前 PR 的提交。',
  },
  replay: {
    title: '一键复现',
    icon: PlayCircleIcon,
    body: (
      <ol>
        <li>检查分享的源码和依赖，确认可信后点击「运行示例」。</li>
        <li>示例提供复现步骤时，选择「全部」或单个面板，点击「一键复现」。复现会关闭同步操作。</li>
        <li>全部复现后会自动对比，优先显示示例输出的结果。想检查页面细节，点击「对比当前画面」。</li>
      </ol>
    ),
  },
  sync: {
    title: '同步操作',
    icon: SwapIcon,
    body: '默认可分别操作各面板。开启「同步操作」会重置预览，请在主面板操作，其他面板会跟随。若同步暂停，可点击「重新同步」从头开始。',
  },
  diff: {
    title: '画面差异',
    icon: ContrastIcon,
    body: (
      <>
        <p>打开「画面差异」查看 DOM、文字和计算样式。悬停预览，点击定位，再点一次取消。用左右箭头逐条检查。</p>
        <ul className="usage-guide__legend">
          <li>
            <i className="usage-guide__before">−</i>
            基准面板中被移除或修改的内容
          </li>
          <li>
            <i className="usage-guide__after">+</i>
            对照面板中新增或修改的内容
          </li>
          <li>
            <i className="usage-guide__selected" />
            列表中当前选中的差异
          </li>
          <li>
            <i className="usage-guide__gap" />
            横向虚线标出缺失元素的参考位置
          </li>
        </ul>
        <p>预览中的虚线框表示自动标记，实线框表示当前查看的元素。关闭「自动展示差异标记」后仍可逐条定位。</p>
      </>
    ),
  },
  layout: {
    title: '面板操作',
    icon: LayoutIcon,
    body: '拖动分隔线调整宽度，双击恢复默认布局。面板右上角可以放大或隐藏面板。再次点击放大位置的还原图标，或在「已隐藏」旁按编号找回面板。',
  },
  share: {
    title: '分享示例',
    icon: LinkIcon,
    body: '点击「分享」，复制链接或 Markdown 徽章。链接包含源码、版本和配置，打开后框架固定，仍可编辑源码或切换组件库版本。关联 PR 时可点击顶部编号查看原始变更。',
  },
  safety: {
    title: '安全说明',
    icon: SecuredIcon,
    body: '分享示例不会自动执行。请先检查源码和依赖，确认可信后再运行。预览在隔离的沙盒中运行，普通输入框可正常使用。点击敏感输入框可填入或清空模拟值。请勿输入真实密码、密钥或个人信息，也不要将它们写入分享源码。',
  },
};

type Section = keyof typeof sections;
type Topic = Section | 'review';

const topics = Object.keys(sections) as Section[];
const GuideContext = createContext<(topic: Topic) => void>(() => {});

export const useUsageGuide = () => useContext(GuideContext);

export const GuideButton: FC<{ review?: boolean }> = ({ review }) => {
  const open = useUsageGuide();

  return (
    <Button icon={<BookOpenIcon />} theme="default" variant="text" onClick={() => open(review ? 'review' : 'start')}>
      使用说明
    </Button>
  );
};

export const UsageGuide: FC<PropsWithChildren> = ({ children }) => {
  const [topic, setTopic] = useState<Topic>('start');
  const [visible, setVisible] = useState(false);
  const expanded: Section[] = topic === 'review' ? ['replay', 'diff'] : [topic];
  const order = [...expanded, ...topics.filter(key => !expanded.includes(key))];

  function open(next: Topic) {
    setTopic(next);
    setVisible(true);
  }

  return (
    <GuideContext.Provider value={open}>
      {children}
      <Drawer
        className="usage-guide"
        destroyOnClose
        footer={false}
        header="使用说明"
        placement="right"
        preventScrollThrough={false}
        showOverlay={false}
        size="var(--guide-width, 420px)"
        visible={visible}
        onClose={() => setVisible(false)}
      >
        <Collapse key={topic} borderless defaultValue={expanded} expandIconPlacement="right">
          {order.map((key) => {
            const { title, icon: Icon, body } = sections[key];

            return (
              <Collapse.Panel
                key={key}
                header={(
                  <span className="usage-guide__title">
                    <Icon size="19px" />
                    {title}
                  </span>
                )}
                value={key}
              >
                <div className="usage-guide__copy">{body}</div>
              </Collapse.Panel>
            );
          })}
        </Collapse>
      </Drawer>
    </GuideContext.Provider>
  );
};
