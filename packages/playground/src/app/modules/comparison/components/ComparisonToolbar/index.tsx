import { useState } from 'react';
import { CheckCircleFilledIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ContrastIcon, InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Popup, Select, Switch } from 'tdesign-react';

import { openGuide, TooltipIcon } from '@app/components';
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
  const pending = waiting || running || visualStatus === '对比中' || Boolean(failedIds.length) || visualStatus === WAITING_FOR_PANELS;
  const name = (id: number) => options.find(option => option.value === id)?.label;
  const status = failedIds.length ? '面板不可用' : visualStatus;
  const summary = result ? result.mode + '暂无差异' : status;
  const position = selected < 0 ? count : (selected + 1) + '/' + count;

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

  return (
    <div className="comparison-toolbar">
      <div className="comparison-toolbar__bar">
        <div className="comparison-toolbar__sync">
          <div className="comparison-toolbar__setting">
            同步操作
            <TooltipIcon
              icon={<InfoCircleIcon />}
              tooltip="开启会重置预览，其他面板将跟随主面板操作。点击查看说明"
              onClick={() => openGuide('sync')}
            />
            <Switch aria-label="同步操作" disabled={running} value={enabled} onChange={value => controls.setEnabled(Boolean(value))} />
          </div>
          <Select
            className="comparison-toolbar__primary"
            disabled={!enabled}
            label={<span>主面板</span>}
            options={options}
            value={primaryId}
            onChange={selectPrimary}
          />
          {pausedPanels.length > 0 && (
            <SyncErrorDialog panels={pausedPanels} onContinue={() => controls.setEnabled(false)} onRestart={() => controls.restart()} />
          )}
        </div>
        <div className="comparison-toolbar__setting comparison-toolbar__markers">
          自动标记差异
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip={`以面板 ${name(primaryId)} 为基准。关闭自动标记后仍可逐条定位，点击查看说明`}
            onClick={() => openGuide('diff')}
          />
          <Switch aria-label="自动标记差异" value={visualDiff} onChange={value => controls.setVisualDiff(Boolean(value))} />
        </div>
        {reproducible && (
          <div className="comparison-toolbar__replay">
            <Button disabled={running} size="small" variant="outline" onClick={reproduce}>一键复现</Button>
            <Select
              aria-label="复现范围"
              disabled={running}
              options={[{ value: 0, label: '全部' }, ...options]}
              size="small"
              value={scope}
              onChange={(value) => { if (typeof value === 'number') setTarget(value); }}
            />
          </div>
        )}
        <div className="comparison-toolbar__diff">
          <div className="comparison-toolbar__summary" role="status">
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
                      <Button className="comparison-toolbar__count" size="small" theme={result.mode === '画面' ? 'warning' : 'primary'} variant="text">
                        {`${result.mode}差异 ${position}`}
                        <ChevronDownIcon />
                      </Button>
                    </Popup>
                    <Button aria-label="上一处差异" icon={<ChevronLeftIcon />} size="small" title="上一处" variant="outline" onClick={() => navigate(-1)} />
                    <Button aria-label="下一处差异" icon={<ChevronRightIcon />} size="small" title="下一处" variant="outline" onClick={() => navigate(1)} />
                  </>
                )
              : (
                  <span className="comparison-toolbar__status">
                    {result && !result.limited && <CheckCircleFilledIcon />}
                    {summary}
                  </span>
                )}
            {result?.limited && <span className="comparison-toolbar__limited" title="仅部分节点参与对比">部分</span>}
          </div>
          <Button className="comparison-toolbar__compare" aria-label="对比当前画面" disabled={pending} icon={<ContrastIcon />} theme="primary" variant="outline" onClick={compare}>
            对比
            <span className="comparison-toolbar__subject">当前画面</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
