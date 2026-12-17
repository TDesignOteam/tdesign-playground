import { useEffect, useState } from 'react';
import { CheckCircleFilledIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ContrastIcon, InfoCircleIcon } from 'tdesign-icons-react';
import { Button, Dialog, MessagePlugin, Popup, Select, Switch } from 'tdesign-react';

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
  onPrimaryChange: (previewId: number) => void;
  onRevealAll: () => void;
  runShared?: () => void;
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

export const ComparisonToolbar: FC<Props> = ({ edited, recordingIssue, runShared, onPrimaryChange, onRevealAll }) => {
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
    ready,
    phase,
    reproducible,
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
  const running = visualStatus === '复现中' || Boolean(phase);
  const single = panels.length === 1;
  const targetFailed = (sync: boolean, id: number) => sync ? failedIds.length > 0 : failedIds.includes(id);
  const canRecord = !running && !edited && ready && !waiting && !targetFailed(enabled, primaryId);
  const canReplay = recording
    ? !running && !edited && !recordingIssue && (Boolean(runShared) || (ready && !targetFailed(recording.enabled, recording.primaryId)))
    : reproducible && canRecord;
  const pending = single || waiting || running || visualStatus === '对比中' || Boolean(failedIds.length) || visualStatus === WAITING_FOR_PANELS;
  const name = (id: number) => options.find(option => option.value === id)?.label;
  const status = failedIds.length ? '面板不可用' : visualStatus;
  const summary = result ? result.mode + '暂无差异' : status;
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

  function reproduce() {
    const mode = recording ?? { enabled, primaryId };
    revealTargets(mode.enabled, mode.primaryId);
    if (recording) {
      controls.playRecording();
      runShared?.();
      return;
    }

    controls.reproduce();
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
            value={primaryId}
            valueDisplay={enabled ? '所有面板' : undefined}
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
          <Switch aria-label="自动标记差异" disabled={single || Boolean(phase)} value={visualDiff} onChange={value => controls.setVisualDiff(Boolean(value))} />
        </div>
        <div className="comparison-toolbar__replay">
          {phase && (
            <Button disabled={phase === 'finishing'} size="small" theme="danger" variant="outline" onClick={() => controls.stopRecording()}>
              {phaseLabels[phase][0]}
            </Button>
          )}
          {!phase && !(runShared && recording) && (
            <Button disabled={!canRecord} size="small" variant="outline" onClick={() => setConfirming(true)}>
              {recording ? '重新录制' : '开始录制'}
            </Button>
          )}
          {!phase && (recording || reproducible) && (
            <Button disabled={!canReplay} size="small" theme="primary" variant="outline" onClick={reproduce}>
              {runShared ? '运行并复现' : '一键复现'}
            </Button>
          )}
          {!phase && recordingIssue && (
            <TooltipIcon icon={<InfoCircleIcon />} theme="warning" tooltip={recordingIssue + '，请恢复原配置或重新录制。'} />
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
              <p>普通输入内容会随操作一起分享，请勿输入隐私信息。最多记录 300 个事件，累计等待不超过 60 秒。</p>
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
            )}
            {!phase && !single && !count && (
              <span className="comparison-toolbar__status">
                {result && !result.limited && <CheckCircleFilledIcon />}
                {summary}
              </span>
            )}
            {!phase && result?.limited && <span className="comparison-toolbar__limited" title="仅部分节点参与对比">部分</span>}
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
