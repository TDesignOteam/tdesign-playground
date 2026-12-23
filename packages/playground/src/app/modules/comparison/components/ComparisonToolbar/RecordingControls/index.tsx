import { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { HelpCircleIcon } from 'tdesign-icons-react';
import { Button, Dialog, Loading, MessagePlugin, Popup } from 'tdesign-react';

import { TooltipIcon } from '@app/components';
import { previewNumber } from '@app/modules/preview';
import { useRecordingSteps, useWorkspaceRecording } from '@app/store/workspace';
import { MAX_DURATION, MAX_STEPS } from '@common/recording';

import type { FC } from 'react';

interface Props {
  edited: boolean;
  recordingIssue?: string;
  targets: number[];
  compileForReplay?: () => void;
  onRevealAll: () => void;
  onRevealPanel: (previewId: number) => void;
}

const phaseLabels = {
  arming: ['取消准备', '准备录制'],
  finishing: ['等待同步', '正在完成同步'],
  loading: ['取消复现', '准备复现'],
  playing: ['停止复现', '复现中'],
  recording: ['结束录制', '录制中'],
};

const RecordingCountdown: FC = () => {
  const remainingSteps = useRecordingSteps() ?? MAX_STEPS;
  const [remaining, setRemaining] = useState(MAX_DURATION / 1000);
  const warning = remainingSteps <= 30 || remaining <= 10;

  useEffect(() => {
    const deadline = performance.now() + MAX_DURATION;
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className={classNames('comparison-toolbar__time', { 'comparison-toolbar__time--warning': warning })}>
      {`剩余 ${remaining} 秒 · ${remainingSteps} 步`}
    </span>
  );
};

export const RecordingControls: FC<Props> = ({ edited, recordingIssue, targets, compileForReplay, onRevealAll, onRevealPanel }) => {
  const {
    compiled,
    compiling,
    controls,
    enabled,
    failedIds,
    panels,
    phase,
    primaryId,
    recordableIds,
    recording,
    recordingError,
  } = useWorkspaceRecording();

  const labels = new Map(panels.map(({ id }, index) => [id, previewNumber(index + 1)]));
  const name = (id: number) => labels.get(id);

  const [confirming, setConfirming] = useState<'record' | 'delete'>();
  // 切换分享链接会重新挂载工作区，只提示进入时已有的录制
  const [guideRecording, setGuideRecording] = useState(recording);

  const running = Boolean(phase);
  const unavailable = panels.filter(panel => panel.version === 'latest' || failedIds.includes(panel.id));
  const canRecord = !running && !edited && compiled && (enabled ? recordableIds.length === panels.length : recordableIds.length > 0);
  const canReplay = recording && !running && !compiling && !recordingIssue && (Boolean(compileForReplay) || compiled)
    && !unavailable.some(panel => targets.includes(panel.id) && (!compileForReplay || panel.version === 'latest'));
  const replaying = phase === 'loading' || phase === 'playing';
  const replayLabel = compileForReplay ? '运行并复现' : '一键复现';
  const showGuide = Boolean(canReplay && recording === guideRecording);

  const previousPhase = useRef(phase);

  useEffect(() => {
    if (recordingError) MessagePlugin.warning(recordingError);
  }, [recordingError]);

  useEffect(() => {
    const stopped = previousPhase.current === 'recording' || previousPhase.current === 'finishing';
    previousPhase.current = phase;
    if (stopped && !phase && recording && !recordingError) {
      MessagePlugin.success(`已保存 ${recording.steps.length} 步操作`);
    }
  }, [phase, recording, recordingError]);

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

  return (
    <div className={classNames('comparison-toolbar__replay', { 'comparison-toolbar__replay--extended': phase || recording })}>
      {phase && (
        <span className="comparison-toolbar__phase" role="status">
          {replaying && <Loading size="1em" />}
          {phaseLabels[phase][1]}
        </span>
      )}
      {phase === 'recording' && <RecordingCountdown />}
      {phase && (
        <Button disabled={phase === 'finishing'} size="small" theme="danger" variant="outline" onClick={() => controls.stopRecording()}>
          {phaseLabels[phase][0]}
        </Button>
      )}
      {!phase && recording && (
        <Popup
          content={(
            <div className="p-td-4 max-w-60">
              <strong>此示例包含操作录制。</strong>
              <p className="my-td-3">
                确认源码可信后，点击按钮即可回放操作。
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
      {!phase && !(compileForReplay && recording && !edited) && (
        <Button disabled={!canRecord} size="small" tag="button" theme={recording ? 'default' : 'primary'} variant="outline" onClick={() => setConfirming('record')}>
          {recording ? '重新录制' : '开始录制'}
        </Button>
      )}
      {!phase && !recording && (
        <TooltipIcon
          className="comparison-toolbar__help"
          icon={<HelpCircleIcon />}
          tooltip="记录预览操作，用于一键复现"
        />
      )}
      {!phase && recording && (
        <Button size="small" theme="danger" variant="text" onClick={() => setConfirming('delete')}>删除录制</Button>
      )}
      {confirming === 'delete' && (
        <Dialog
          confirmBtn={{ content: '确认删除', theme: 'danger' }}
          header="删除录制？"
          placement="center"
          theme="warning"
          visible
          width="min(420px, calc(100vw - 32px))"
          onClose={() => setConfirming(undefined)}
          onConfirm={() => {
            setConfirming(undefined);
            controls.clearRecording();
          }}
        >
          录制删除后无法恢复，源码和预览面板不受影响。
        </Dialog>
      )}
      {confirming === 'record' && (
        <Dialog
          confirmBtn={{ content: '开始录制', disabled: !canRecord }}
          header="录制预览操作"
          placement="center"
          visible
          width="min(420px, calc(100vw - 32px))"
          onClose={() => setConfirming(undefined)}
          onConfirm={() => {
            setConfirming(undefined);
            onRevealAll();
            controls.startRecording();
          }}
        >
          <div className="flex flex-col gap-td-3">
            <p>{enabled ? `将重置全部面板，请在主面板 ${name(primaryId)} 操作。` : `将重置面板 ${recordableIds.map(name).join('、')}。`}</p>
            <p>{`最多 ${MAX_STEPS} 步，${MAX_DURATION / 1000} 秒后自动结束。`}</p>
            {recording && <p>保存后替换原录制。</p>}
          </div>
        </Dialog>
      )}
    </div>
  );
};
