import { useEffect, useState } from 'react';
import { CheckCircleFilledIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ContrastIcon, InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Dialog, MessagePlugin, Popup, Select, Switch } from 'tdesign-react';

import { openGuide, TooltipIcon } from '@app/components';
import { previewNumber } from '@app/modules/preview';
import { useWorkspaceComparison } from '@app/store/workspace';
import { MAX_DURATION, MAX_STEPS } from '@common/recording';

import { changedRanges } from '../../utils';
import { SyncErrorDialog } from './SyncErrorDialog';

import type { FC } from 'react';
import type { VisualDifference } from '../../utils';

import './index.less';

interface DiffLineProps {
  dom?: string;
  panel?: string;
  peerDOM?: string;
  peerValue?: string;
  side: 'before' | 'after';
  value?: string;
}

const statusLabels = {
  idle: '',
  waiting: '等待面板运行就绪',
  comparing: '对比中',
  settling: '等待画面稳定',
  stale: '画面已变更，待对比',
  timeout: '画面未稳定，请重试',
};

const phaseLabels = {
  arming: ['取消准备', '准备录制'],
  finishing: ['等待同步', '正在完成同步'],
  recording: ['结束录制', '录制中'],
  loading: ['取消准备', '准备复现'],
  playing: ['停止复现', '复现中'],
};

interface Props {
  edited: boolean;
  recordingIssue?: string;
  onEqualize: () => void;
  onPrimaryChange: (previewId: number) => void;
  onRevealAll: () => void;
  runShared?: () => void;
}

function differenceLabel(change: VisualDifference) {
  switch (change.kind) {
    case 'observation': return change.label;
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

function RecordingCountdown() {
  const [remaining, setRemaining] = useState(MAX_DURATION / 1000);

  useEffect(() => {
    const deadline = performance.now() + MAX_DURATION;
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, []);

  return <span className="comparison-toolbar__time">{`剩余 ${remaining} 秒`}</span>;
}

export const ComparisonToolbar: FC<Props> = ({ edited, recordingIssue, runShared, onEqualize, onPrimaryChange, onRevealAll }) => {
  const {
    controls,
    result,
    visualStatus,
    enabled,
    failedIds,
    panels,
    primaryId,
    pausedIds,
    recording,
    recordingError,
    compiled,
    phase,
    visualDiff,
    waiting,
  } = useWorkspaceComparison();

  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (recordingError) MessagePlugin.warning(recordingError);
  }, [recordingError]);

  const options = panels.map(({ id }, index) => ({ value: id, label: previewNumber(index + 1) }));
  const pausedPanels = options.filter(({ value }) => pausedIds.includes(value));

  const changes = result?.changes ?? [];
  const count = changes.length;
  const selected = result?.selected ?? -1;
  const running = Boolean(phase);
  const single = panels.length === 1;
  const targetUnavailable = (sync: boolean, id: number) => panels.some(panel =>
    (sync || panel.id === id) && (panel.version === 'latest' || failedIds.includes(panel.id)));
  const canRecord = !running && !edited && compiled && !waiting && !targetUnavailable(enabled, primaryId);
  const canReplay = recording && !running && !edited && !recordingIssue
    && (Boolean(runShared) || compiled) && !targetUnavailable(recording.enabled, recording.primaryId);
  const pending = single || waiting || running || visualStatus === 'comparing' || targetUnavailable(true, primaryId) || visualStatus === 'waiting';
  const name = (id: number) => options.find(option => option.value === id)?.label;
  const status = failedIds.length ? '面板不可用' : statusLabels[visualStatus];
  const modeLabel = result?.mode === 'observations' ? '结果' : '画面';
  let summary = result ? modeLabel + '暂无差异' : status;
  if (result?.layoutSkipped) summary = '内容与样式暂无差异';
  if (result?.limited) summary = '已采集区域暂无差异';
  const position = selected < 0 ? count : (selected + 1) + '/' + count;

  function compare() {
    onRevealAll();
    controls.compare();
  }

  function revealTargets(sync: boolean, id: number) {
    if (sync && !single) {
      onRevealAll();
    } else {
      onPrimaryChange(id);
    }
  }

  function replayRecording() {
    if (!recording) return;

    revealTargets(recording.enabled, recording.primaryId);
    controls.playRecording();
    runShared?.();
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
              tooltip={enabled ? `请在主面板 ${name(primaryId)} 操作，其他面板会跟随。关闭同步后可切换主面板。` : '开启会重置预览，其他面板将跟随主面板操作。点击查看说明'}
              onClick={() => openGuide('sync')}
            />
            <Switch
              aria-label="同步操作"
              disabled={single || running}
              value={enabled}
              onChange={(value) => {
                if (value) onPrimaryChange(primaryId);
                controls.setEnabled(Boolean(value));
              }}
            />
          </div>
          <Select
            className="comparison-toolbar__primary"
            disabled={enabled || single || running}
            label={enabled ? undefined : <span>主面板</span>}
            options={options}
            showArrow={!enabled}
            value={primaryId}
            valueDisplay={enabled ? '全部面板' : undefined}
            onChange={selectPrimary}
          />
          {pausedPanels.length > 0 && (
            <SyncErrorDialog panels={pausedPanels} onContinue={() => controls.setEnabled(false)} onRestart={() => controls.restart()} />
          )}
        </div>
        <div className="comparison-toolbar__replay">
          {phase === 'recording' && <RecordingCountdown />}
          {phase && (
            <Button disabled={phase === 'finishing'} size="small" theme="danger" variant="outline" onClick={() => controls.stopRecording()}>
              {phaseLabels[phase][0]}
            </Button>
          )}
          {!phase && !(runShared && recording) && (
            <Button disabled={!canRecord} size="small" tag="button" variant="outline" onClick={() => setConfirming(true)}>
              {recording ? '重新录制' : '开始录制'}
            </Button>
          )}
          {!phase && recording && (
            <Button disabled={!canReplay} size="small" tag="button" theme="primary" variant="outline" onClick={replayRecording}>
              {runShared ? '运行并复现' : '一键复现'}
            </Button>
          )}
          {confirming && (
            <Dialog
              confirmBtn="开始录制"
              header={`录制面板 ${name(primaryId)} 的操作`}
              placement="center"
              visible
              width="min(420px, calc(100vw - 32px))"
              onClose={() => setConfirming(false)}
              onConfirm={() => {
                setConfirming(false);
                revealTargets(enabled, primaryId);
                controls.startRecording();
              }}
            >
              <p>
                {enabled && !single ? '将重置全部面板并同步操作。' : '仅重置和录制所选主面板。'}
                录制期间请在主面板操作，完成后点击「结束录制」。
              </p>
              <p>{`普通输入内容会随操作一起分享。最多记录 ${MAX_STEPS} 个事件，${MAX_DURATION / 1000} 秒后自动结束并保存。`}</p>
              {recording && (
                <Button
                  size="small"
                  theme="danger"
                  variant="text"
                  onClick={() => {
                    controls.clearRecording();
                    setConfirming(false);
                  }}
                >
                  删除现有录制
                </Button>
              )}
            </Dialog>
          )}
        </div>
        <div className="comparison-toolbar__setting comparison-toolbar__markers">
          自动标记差异
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip={`以面板 ${name(primaryId)} 为基准。手动对比始终标记全部差异，点击查看说明`}
            onClick={() => openGuide('diff')}
          />
          <Switch aria-label="自动标记差异" disabled={single || Boolean(phase)} value={visualDiff} onChange={value => controls.setVisualDiff(Boolean(value))} />
        </div>
        <div className="comparison-toolbar__diff">
          <div className="comparison-toolbar__summary" role="status">
            {phase && (
              <span className="text-td-brand">
                {phase === 'recording' && `面板 ${name(primaryId)} `}
                {phaseLabels[phase][1]}
              </span>
            )}
            {!phase && !single && result && count > 0 && (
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
                              {differenceLabel(change)}
                            </strong>
                            {change.selector && <code>{change.selector}</code>}
                            <DiffLine dom={change.beforeDOM} panel={name(primaryId)} peerDOM={change.afterDOM} peerValue={change.afterText} side="before" value={change.beforeText} />
                            <DiffLine dom={change.afterDOM} panel={name(change.peerPanelId)} peerDOM={change.beforeDOM} peerValue={change.beforeText} side="after" value={change.afterText} />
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
                  <Button className="comparison-toolbar__count" size="small" theme={result.mode === 'visual' ? 'warning' : 'primary'} variant="text">
                    {`${modeLabel}差异 ${position}`}
                    <ChevronDownIcon />
                  </Button>
                </Popup>
                <Button aria-label="上一处差异" icon={<ChevronLeftIcon />} size="small" title="上一处" variant="outline" onClick={() => navigate(-1)} />
                <Button aria-label="下一处差异" icon={<ChevronRightIcon />} size="small" title="下一处" variant="outline" onClick={() => navigate(1)} />
              </>
            )}
            {!phase && !single && !count && (
              <span className="comparison-toolbar__status">
                {result && !result.limited && !result.layoutSkipped && <CheckCircleFilledIcon />}
                {summary}
              </span>
            )}
            {!phase && count > 0 && result?.limited && <span className="comparison-toolbar__limited" title="仅部分节点参与对比">部分</span>}
            {!phase && result?.layoutSkipped && (
              <Button
                size="small"
                title="面板宽度不同，已跳过非等宽面板的布局对比。点击恢复等宽并重新对比"
                variant="text"
                onClick={() => {
                  onEqualize();
                  controls.compare();
                }}
              >
                统一宽度后对比
              </Button>
            )}
          </div>
          <Button className="comparison-toolbar__compare" aria-label="对比当前画面" disabled={pending} icon={<ContrastIcon />} tag="button" theme="primary" variant="outline" onClick={compare}>
            对比
            <span className="comparison-toolbar__subject">当前画面</span>
          </Button>
        </div>
      </div>
      {!phase && recordingIssue && (
        <div className="text-td-warning mt-td-3" role="status">
          {recordingIssue}
          ，恢复原配置或重新录制后可复现。
        </div>
      )}
    </div>
  );
};
