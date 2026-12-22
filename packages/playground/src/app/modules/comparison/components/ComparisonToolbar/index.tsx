import { useEffect, useRef, useState } from 'react';
import { CheckCircleFilledIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ContrastIcon, InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Dialog, MessagePlugin, Popup, Switch } from 'tdesign-react';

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
  targets: number[];
  compileForReplay?: () => void;
  onEqualize: () => void;
  onRevealAll: () => void;
  onRevealPanel: (previewId: number) => void;
}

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

export const ComparisonToolbar: FC<Props> = ({ edited, recordingIssue, targets, compileForReplay, onEqualize, onRevealPanel, onRevealAll }) => {
  const {
    controls,
    result,
    visualStatus,
    enabled,
    failedIds,
    recordableIds,
    panels,
    primaryId,
    pausedIds,
    recording,
    recordingError,
    compiled,
    compiling,
    phase,
    visualDiff,
    waiting,
  } = useWorkspaceComparison();

  const [confirming, setConfirming] = useState(false);
  // 切换分享链接会重新挂载工作区，只提示进入时已有的录制。
  const [guideRecording, setGuideRecording] = useState(recording);

  useEffect(() => {
    if (recordingError) MessagePlugin.warning(recordingError);
  }, [recordingError]);

  const labels = new Map(panels.map(({ id }, index) => [id, previewNumber(index + 1)]));
  const name = (id: number) => labels.get(id);

  const changes = result?.changes ?? [];
  const count = changes.length;
  const selected = result?.selected ?? -1;
  const running = Boolean(phase);
  const single = panels.length === 1;
  const unavailable = panels.filter(panel => panel.version === 'latest' || failedIds.includes(panel.id));
  const canRecord = !running && !edited && compiled && (enabled ? recordableIds.length === panels.length : recordableIds.length > 0);
  const canReplay = recording && !running && !compiling && !recordingIssue && (Boolean(compileForReplay) || compiled)
    && !unavailable.some(panel => targets.includes(panel.id) && (!compileForReplay || panel.version === 'latest'));
  const replayLabel = compileForReplay ? '运行并复现' : '一键复现';
  const showGuide = Boolean(canReplay && recording === guideRecording);

  const pending = single || waiting || visualStatus === 'comparing' || Boolean(unavailable.length) || visualStatus === 'waiting';
  const status = failedIds.length ? '面板不可用' : statusLabels[visualStatus];
  let summary = result ? '画面暂无差异' : status;
  if (result?.layoutSkipped) summary = '内容与样式暂无差异';
  if (result?.limited) summary = '已采集区域暂无差异';
  const position = selected < 0 ? count : (selected + 1) + '/' + count;

  const previousPhase = useRef(phase);

  useEffect(() => {
    const stopped = previousPhase.current === 'recording' || previousPhase.current === 'finishing';
    previousPhase.current = phase;
    if (stopped && !phase && recording && !recordingError) {
      MessagePlugin.success(`已保存 ${recording.steps.length} 个操作事件，可复现或分享。`);
    }
  }, [phase, recording, recordingError]);

  function compare() {
    onRevealAll();
    controls.compare();
  }

  function replayRecording() {
    if (!canReplay) return;

    setGuideRecording(undefined);

    if (targets.length === 1) {
      onRevealPanel(targets[0]);
    } else {
      onRevealAll();
    }

    compileForReplay?.();
    controls.playRecording();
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

  return (
    <div className="comparison-toolbar">
      <div className="comparison-toolbar__bar">
        <div className="comparison-toolbar__sync">
          <div className="comparison-toolbar__setting">
            同步操作
            <TooltipIcon
              icon={<InfoCircleIcon />}
              tooltip={enabled ? `请在主面板 ${name(primaryId)} 操作，其他面板会跟随。关闭同步后可分别操作。` : '开启会重置预览，其他面板将跟随主面板操作。点击查看说明'}
              onClick={() => openGuide('sync')}
            />
            <Switch
              aria-label="同步操作"
              disabled={single || running}
              value={enabled}
              onChange={(value) => {
                if (value) onRevealPanel(primaryId);
                controls.setEnabled(Boolean(value));
              }}
            />
          </div>
          {pausedIds.length > 0 && (
            <SyncErrorDialog labels={pausedIds.map(name).join('、')} onContinue={() => controls.setEnabled(false)} onRestart={() => controls.restart()} />
          )}
        </div>
        <div className="comparison-toolbar__replay">
          {phase && <span className="text-td-brand" role="status">{phaseLabels[phase][1]}</span>}
          {phase === 'recording' && <RecordingCountdown />}
          {phase && (
            <Button disabled={phase === 'finishing'} size="small" theme="danger" variant="outline" onClick={() => controls.stopRecording()}>
              {phaseLabels[phase][0]}
            </Button>
          )}
          {!phase && !(compileForReplay && recording && !edited) && (
            <Button disabled={!canRecord} size="small" tag="button" variant="outline" onClick={() => setConfirming(true)}>
              {recording ? '重新录制' : '开始录制'}
            </Button>
          )}
          {!phase && recording && (
            <Popup
              content={(
                <div className="p-td-2 max-w-60">
                  <strong>此示例包含操作录制</strong>
                  <p className="my-td-3">
                    确认源码和依赖可信后，点击「
                    {replayLabel}
                    」，即可按录制顺序回放操作。
                  </p>
                  <div className="text-right">
                    <Button size="small" onClick={() => setGuideRecording(undefined)}>知道了</Button>
                  </div>
                </div>
              )}
              placement="bottom-left"
              showArrow
              trigger="click"
              visible={showGuide}
              onVisibleChange={(visible) => {
                if (!visible) setGuideRecording(undefined);
              }}
            >
              <Button disabled={!canReplay} size="small" tag="button" theme="primary" variant="outline" onClick={replayRecording}>
                {replayLabel}
              </Button>
            </Popup>
          )}
          {!phase && !recording && (
            <TooltipIcon
              icon={<InfoCircleIcon />}
              tooltip="先运行示例，再录制预览中的点击、输入和滚动。可用修改后的源码和依赖复现，也可分享。点击查看说明"
              onClick={() => openGuide('replay')}
            />
          )}
          {!phase && recording && (
            <Popup
              content={(
                <div>
                  <p>{recording.enabled ? '同步复现 · 当前全部面板' : '独立复现 · 面板 ' + targets.map(id => name(id) ?? '已删除').join('、')}</p>
                  <p>{`${recording.steps.length} 个操作事件 · 使用当前源码和依赖`}</p>
                  <Button size="small" theme="danger" variant="text" onClick={() => controls.clearRecording()}>删除录制</Button>
                </div>
              )}
              trigger="click"
            >
              <Button aria-label="录制详情" icon={<InfoCircleIcon />} shape="circle" size="small" title="录制详情" variant="text" />
            </Popup>
          )}
          {confirming && (
            <Dialog
              confirmBtn={{ content: '开始录制', disabled: !canRecord }}
              header="录制预览操作"
              placement="center"
              visible
              width="min(420px, calc(100vw - 32px))"
              onClose={() => setConfirming(false)}
              onConfirm={() => {
                setConfirming(false);
                onRevealAll();
                controls.startRecording();
              }}
            >
              <p>{enabled ? `将重置全部面板。请在主面板 ${name(primaryId)} 操作，其他面板会跟随。` : `将重置已就绪的面板 ${recordableIds.map(name).join('、')}。可交替操作，自动记录每一步所在的面板。`}</p>
              <p className="my-td-3">点击、输入或滚动后，点击「结束录制」。可修改源码或依赖后复现，也可分享给他人。</p>
              <p>{`鼠标轨迹和普通输入会随操作分享，请勿输入隐私信息。上限 ${MAX_STEPS} 个事件，${MAX_DURATION / 1000} 秒后自动结束。`}</p>
              {recording && <p>成功保存后将替换原录制。</p>}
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
          <Switch aria-label="自动标记差异" disabled={single} value={visualDiff} onChange={value => controls.setVisualDiff(Boolean(value))} />
        </div>
        <div className="comparison-toolbar__diff">
          <div className="comparison-toolbar__summary" role="status">
            {!single && result && count > 0 && (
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
                  <Button className="comparison-toolbar__count" size="small" theme="warning" variant="text">
                    {`画面差异 ${position}`}
                    <ChevronDownIcon />
                  </Button>
                </Popup>
                <Button aria-label="上一处差异" icon={<ChevronLeftIcon />} size="small" title="上一处" variant="outline" onClick={() => navigate(-1)} />
                <Button aria-label="下一处差异" icon={<ChevronRightIcon />} size="small" title="下一处" variant="outline" onClick={() => navigate(1)} />
              </>
            )}
            {!single && !count && (
              <span className="comparison-toolbar__status">
                {result && !result.limited && !result.layoutSkipped && <CheckCircleFilledIcon />}
                {summary}
              </span>
            )}
            {count > 0 && result?.limited && <span className="comparison-toolbar__limited" title="仅部分节点参与对比">部分</span>}
            {result?.layoutSkipped && (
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
          ，请重新录制。
        </div>
      )}
    </div>
  );
};
