import classNames from 'classnames';
import { CheckCircleFilledIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from 'tdesign-icons-react';
import { Button, Loading, Popup } from 'tdesign-react';

import { useWorkspaceDifferences } from '../../../../../store/workspace';
import { previewNumber } from '../../../../preview';
import { changedRanges } from '../../../utils';

import type { FC } from 'react';
import type { VisualDifference } from '../../../utils';

interface Props {
  onEqualize: () => void;
  onRevealAll: () => void;
}

interface DiffLineProps {
  dom?: string;
  panel?: string;
  peerDOM?: string;
  peerValue?: string;
  side: 'before' | 'after';
  value?: string;
}

const statusLabels = {
  comparing: '对比中',
  idle: '',
  timeout: '画面未稳定，等待变化',
  waiting: '',
};

function differenceLabel(change: VisualDifference) {
  switch (change.kind) {
    case 'added': return '新增元素';
    case 'removed': return '移除元素';
    case 'content': return change.unexpanded ? '内容或状态变化（值未展开）' : '内容或状态变化';
    case 'style': return change.unexpanded ? '样式变化（伪元素或未展开的属性）' : '样式变化 · 计算样式';
    case 'layout': return change.relatedNodes ? '布局变化（' + (change.relatedNodes.length + 1) + ' 处同幅位移）' : '布局变化';
  }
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
  const missing = !dom && value === undefined;
  let mark = '';
  if (!missing) mark = side === 'before' ? '−' : '+';
  const label = (
    <b>
      <span className="comparison-toolbar__mark">{mark}</span>
      {panel}
    </b>
  );

  if (missing) {
    return (
      <span className={`comparison-toolbar__line comparison-toolbar__line--${side} comparison-toolbar__line--missing`}>
        {label}
        <span>未显示</span>
      </span>
    );
  }

  const showValue = !dom || (value && !dom.includes(`>${value}<`));

  return (
    <span className={`comparison-toolbar__line comparison-toolbar__line--${side}`}>
      {label}
      <span>
        {dom && <code>{highlight(dom, peerDOM)}</code>}
        {showValue && <span>{value ? highlight(value, peerValue) : (value ?? '未显示') || '（空）'}</span>}
      </span>
    </span>
  );
};

export const DifferenceControls: FC<Props> = ({ onEqualize, onRevealAll }) => {
  const {
    controls,
    failedIds,
    panels,
    previousResult,
    primaryId,
    result,
    visualDiff,
    visualStatus,
  } = useWorkspaceDifferences();

  const labels = new Map(panels.map(({ id }, index) => [id, previewNumber(index + 1)]));
  const name = (id: number) => labels.get(id);

  const changes = result?.changes ?? [];
  const count = changes.length;
  const selected = result?.selected ?? -1;
  const status = failedIds.length ? '面板不可用' : statusLabels[visualStatus];
  const summary = result ? '暂无差异' : status;
  const awaiting = !failedIds.length && visualStatus === 'comparing';
  const limitedHint = result?.limited ? '仅部分节点参与对比' : undefined;
  // 序号 0 表示全部差异
  const position = selected + 1;

  function selectDifference(index: number) {
    onRevealAll();
    controls.selectDifference(index);
  }

  function navigate(step: -1 | 1) {
    const size = count + 1;
    const next = (position + step + size) % size;
    selectDifference(next - 1);
  }

  return (
    <>
      {visualDiff && (
        <div className="comparison-toolbar__diff">
          <div
            className="comparison-toolbar__summary"
            role="status"
          >
            {previousResult && <span className="comparison-toolbar__previous text-td-warning">上次运行结果</span>}
            {result && count > 0 && (
              <>
                <Popup
                  content={(
                    <div className="comparison-toolbar__list">
                      {changes.map((change, i) => (
                        <div key={i}>
                          <button
                            className={classNames('comparison-toolbar__item', { 'comparison-toolbar__item--selected': selected === i })}
                            type="button"
                            onClick={() => selectDifference(selected === i ? -1 : i)}
                            onMouseEnter={() => controls.hoverDifference(i)}
                            onMouseLeave={() => controls.hoverDifference(-1)}
                          >
                            <strong>
                              <span className="comparison-toolbar__index">{previewNumber(i + 1)}</span>
                              {differenceLabel(change)}
                            </strong>
                            {change.selector && <code>{change.selector}</code>}
                            <DiffLine
                              dom={change.beforeDOM}
                              panel={name(primaryId)}
                              peerDOM={change.afterDOM}
                              peerValue={change.afterText}
                              side="before"
                              value={change.beforeText}
                            />
                            <DiffLine
                              dom={change.afterDOM}
                              panel={name(change.peerPanelId)}
                              peerDOM={change.beforeDOM}
                              peerValue={change.beforeText}
                              side="after"
                              value={change.afterText}
                            />
                          </button>
                          {change.layoutImpacts && (
                            <details className="comparison-toolbar__impacts">
                              <summary>{`连带影响 · ${change.layoutImpacts.length} 处位移`}</summary>
                              {change.layoutImpacts.map(({ offset, selector }, index) => (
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
                  <Button
                    className="comparison-toolbar__count"
                    size="small"
                    variant="text"
                  >
                    画面差异
                    {' '}
                    <span className="comparison-toolbar__count-value">{count}</span>
                    <ChevronDownIcon />
                  </Button>
                </Popup>
                <div className="comparison-toolbar__navigation">
                  <Button
                    icon={<ChevronLeftIcon />}
                    shape="square"
                    size="small"
                    title="上一处"
                    variant="text"
                    onClick={() => navigate(-1)}
                  />
                  <span className="comparison-toolbar__position">{position || '全部'}</span>
                  <Button
                    icon={<ChevronRightIcon />}
                    shape="square"
                    size="small"
                    title="下一处"
                    variant="text"
                    onClick={() => navigate(1)}
                  />
                </div>
              </>
            )}
            {!count && summary && (
              <div
                key={result ? 'result' : visualStatus}
                className="comparison-toolbar__status"
              >
                <div className="comparison-toolbar__status-icon">
                  {awaiting
                    ? <Loading size="1em" />
                    : !previousResult && result && !result.limited && !result.layoutSkipped && <CheckCircleFilledIcon />}
                </div>
                <span title={limitedHint}>{summary}</span>
              </div>
            )}
            {count > 0 && limitedHint && (
              <span
                className="comparison-toolbar__limited"
                title={limitedHint}
              >
                部分
              </span>
            )}
          </div>
          {result?.layoutSkipped && (
            <div className="comparison-toolbar__actions">
              <Button
                className="comparison-toolbar__equalize"
                size="small"
                title="宽度不同，已跳过布局对比"
                variant="outline"
                onClick={onEqualize}
              >
                统一宽度
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
};
