import { useState } from 'react';
import { InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Popup, Select, Switch, Tooltip } from 'tdesign-react';

import { TooltipIcon, useUsageGuide } from '@app/components';
import { previewNumber } from '@app/modules/preview';
import { useWorkspaceComparison } from '@app/store/workspace';

import { WAITING_FOR_PANELS } from '../../controllers';
import { changedRanges } from '../../utils';
import { SyncErrorDialog } from './SyncErrorDialog';

import type { FC } from 'react';

import './index.less';

interface DiffLineProps {
  dom?: string;
  panel?: string;
  peerDOM?: string;
  peerValue?: string;
  side: 'before' | 'after';
  value?: string;
}

interface Props {
  onPrimaryChange: (previewId: number) => void;
  onRevealAll: () => void;
}

function highlight(text: string, peer?: string) {
  const ranges = changedRanges(text, peer ?? '');
  let previous = 0;
  const fragments = ranges.flatMap(([start, end]) => {
    const prefix = text.slice(previous, start);
    previous = end;
    return [prefix, <mark key={start}>{text.slice(start, end)}</mark>];
  });
  return [...fragments, text.slice(previous)];
}

const DiffLine: FC<DiffLineProps> = ({ dom, panel, peerDOM, peerValue, side, value }) => {
  if (!dom && value === undefined) {
    return (
      <span className={`comparison-toolbar__line comparison-toolbar__line--${side} comparison-toolbar__line--missing`}>
        <b>{panel}</b>
        <span>未显示</span>
      </span>
    );
  }

  const showValue = !dom || (value && !dom.includes(`>${value}<`));

  return (
    <span className={`comparison-toolbar__line comparison-toolbar__line--${side}`}>
      <b>{`${side === 'before' ? '−' : '+'} ${panel}`}</b>
      <span>
        {dom && <code>{highlight(dom, peerDOM)}</code>}
        {showValue && <span>{value ? highlight(value, peerValue) : (value ?? '未显示') || '（空）'}</span>}
      </span>
    </span>
  );
};

export const ComparisonToolbar: FC<Props> = ({ onPrimaryChange, onRevealAll }) => {
  const openGuide = useUsageGuide();
  const {
    controls,
    result,
    visualStatus,
    enabled,
    failedIds,
    panels,
    primaryId,
    pausedIds,
    reproducible,
    visualDiff,
    waiting,
  } = useWorkspaceComparison();

  const options = panels.map(({ id }, index) => ({ value: id, label: previewNumber(index + 1) }));
  const [target, setTarget] = useState(0);
  const scope = options.some(option => option.value === target) ? target : 0;
  const pausedPanels = options.filter(({ value }) => pausedIds.includes(value));

  const changes = result?.changes ?? [];
  const count = changes.length;
  const selected = result?.selected ?? -1;
  const running = visualStatus === '复现中';
  const pending = waiting || running || Boolean(failedIds.length) || visualStatus === WAITING_FOR_PANELS;
  const name = (id: number) => options.find(option => option.value === id)?.label;
  const status = failedIds.length ? '面板不可用' : visualStatus;
  const summary = result ? `${result.mode}暂无差异` : status;

  function compare() {
    onRevealAll();
    controls.compare();
  }

  function reproduce() {
    onRevealAll();
    controls.reproduce(scope);
  }

  function selectDifference(index: number) {
    onRevealAll();
    controls.selectDifference(index);
  }

  function navigate(step: number) {
    const current = selected < 0 && step < 0 ? 0 : selected;
    const index = (current + step + count) % count;
    selectDifference(index);
  }

  function selectPrimary(id: unknown) {
    if (typeof id !== 'number') return;

    controls.setPrimary(id);
    onPrimaryChange(id);
  }

  const primary = { id: primaryId, options, select: selectPrimary };
  const sync = { enabled, setEnabled: (value: boolean) => controls.setEnabled(value) };

  return (
    <div className="comparison-toolbar">
      <div className="comparison-toolbar__controls">
        {reproducible && (
          <div className="flex gap-td-3 items-center">
            <Button loading={running} theme="primary" onClick={reproduce}>一键复现</Button>
            <Select
              className="flex-[0_0_150px] min-w-0"
              label={<span className="text-td-secondary">复现范围</span>}
              options={[{ value: 0, label: '全部' }, ...options]}
              value={scope}
              onChange={(value) => { if (typeof value === 'number') setTarget(value); }}
            />
          </div>
        )}
        {enabled && (
          <Select
            className="flex-[0_0_128px] min-w-0"
            label={<span className="text-td-secondary">主面板</span>}
            options={primary.options}
            value={primary.id}
            onChange={primary.select}
          />
        )}
        <div className="flex gap-td-4 whitespace-nowrap items-center">
          <span className="font-semibold max-[760px]:[min-inline-size:6em]">同步操作</span>
          <Switch
            disabled={running}
            value={sync.enabled}
            onChange={sync.setEnabled}
          />
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip="查看同步操作说明"
            onClick={() => openGuide('sync')}
          />
        </div>
        {pausedPanels.length > 0 && (
          <>
            <SyncErrorDialog panels={pausedPanels} onContinue={() => controls.setEnabled(false)} onRestart={() => controls.restart()} />
            <Tooltip content="重新加载所有预览，从初始状态开始同步">
              <Button size="small" theme="warning" variant="outline" onClick={() => controls.restart()}>
                重新同步
              </Button>
            </Tooltip>
          </>
        )}
      </div>
      <div className="comparison-toolbar__diff">
        <div className="comparison-toolbar__summary">
          {result && count > 0
            ? (
                <>
                  <Popup
                    content={(
                      <div className="comparison-toolbar__list">
                        {changes.map((change, i) => (
                          <div key={i}>
                            <button
                              className="comparison-toolbar__item"
                              data-selected={selected === i}
                              type="button"
                              onClick={() => selectDifference(selected === i ? -1 : i)}
                              onMouseEnter={() => controls.hoverDifference(i)}
                              onMouseLeave={() => controls.hoverDifference(-1)}
                            >
                              <strong>
                                {i + 1}
                                .
                                {' '}
                                {change.label === '样式变化' ? '样式变化 · 计算样式' : change.label}
                              </strong>
                              {change.selector && <code>{change.selector}</code>}
                              <DiffLine dom={change.beforeDOM} panel={name(primaryId)} peerDOM={change.afterDOM} peerValue={change.after} side="before" value={change.before} />
                              <DiffLine dom={change.afterDOM} panel={name(change.peer)} peerDOM={change.beforeDOM} peerValue={change.before} side="after" value={change.after} />
                            </button>
                            {change.impacts && (
                              <details className="comparison-toolbar__impacts">
                                <summary>{`连带影响 · ${change.impacts.length} 处位移`}</summary>
                                {change.impacts.map(({ offset, selector }, index) => (
                                  <div key={index}>
                                    <code>{selector}</code>
                                    <span>{`${offset > 0 ? '下移' : '上移'} ${Number(Math.abs(offset).toFixed(1))}px`}</span>
                                  </div>
                                ))}
                              </details>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    placement="bottom-right"
                    trigger="click"
                    onVisibleChange={(visible) => { if (!visible) controls.hoverDifference(-1); }}
                  >
                    <Button size="small" theme={result.mode === '画面' ? 'warning' : 'primary'} variant="text">
                      {result.mode}
                      差异
                      {' '}
                      {count}
                      {' '}
                      ▾
                    </Button>
                  </Popup>
                  <Button size="small" title="上一处" variant="outline" onClick={() => navigate(-1)}>‹</Button>
                  <span className="comparison-toolbar__diff-status">
                    {selected < 0 ? '–' : selected + 1}
                    /
                    {count}
                  </span>
                  <Button size="small" title="下一处" variant="outline" onClick={() => navigate(1)}>›</Button>
                </>
              )
            : (
                <span className={summary === WAITING_FOR_PANELS ? 'comparison-toolbar__waiting' : 'text-td-secondary'}>{summary}</span>
              )}
          {result?.limited && <span>仅部分节点</span>}
        </div>
        <div className="flex gap-td-4 items-center">
          <span>自动展示差异标记</span>
          <Switch value={visualDiff} onChange={value => controls.setVisualDiff(Boolean(value))} />
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip={`基准面板 ${name(primaryId)} · 查看差异标记说明`}
            onClick={() => openGuide('diff')}
          />
        </div>
        <Button disabled={pending} variant="outline" onClick={compare}>对比当前画面</Button>
      </div>
    </div>
  );
};
