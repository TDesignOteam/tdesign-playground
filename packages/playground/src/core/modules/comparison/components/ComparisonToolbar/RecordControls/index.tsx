import { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { HelpCircleIcon } from 'tdesign-icons-react';
import { Button, Dialog, Guide, Loading, MessagePlugin } from 'tdesign-react';

import { MAX_DURATION, missingFiles, supplyFiles } from '@playground/common/record';
import { TooltipIcon } from '@playground/core/components';
import { previewNumber } from '@playground/core/modules/preview';
import { useWorkspaceRecord } from '@playground/core/store/workspace';

import type { FC } from 'react';

import './index.less';

interface Props {
  edited: boolean;
  targets: number[];
  compileForReplay?: () => void;
  onRevealAll: () => void;
  onRevealPanel: (previewId: number) => void;
}

interface GuideContentProps {
  fileHint?: string;
  onReplay: () => void;
  onSkip: () => void;
}

const phaseLabels = {
  arming: ['取消准备', '准备录制'],
  finishing: ['等待同步', '正在完成同步'],
  loading: ['取消复现', '准备复现'],
  playing: ['停止复现', '复现中'],
  recording: ['结束录制'],
};

function describeFiles(counts: Map<string, number>) {
  return Array.from(counts, ([extension, count]) => (
    extension ? `${count} 个 ${extension.slice(1).toUpperCase()} 文件` : `${count} 个任意类型文件`
  )).join('、');
}

const RecordCountdown: FC = () => {
  const [remaining, setRemaining] = useState(MAX_DURATION / 1000);
  const warning = remaining <= 10;

  useEffect(() => {
    const deadline = performance.now() + MAX_DURATION;
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className={classNames('comparison-toolbar__time', { 'comparison-toolbar__time--warning': warning })}>
      {`剩余 ${remaining} 秒`}
    </span>
  );
};

const GuideContent: FC<GuideContentProps> = ({ fileHint, onReplay, onSkip }) => (
  <div className="recording-guide">
    <strong>此示例包含操作录制</strong>
    <p className="recording-guide__description">
      {fileHint ? `复现需要选择 ${fileHint}` : '确认源码可信后，点击按钮即可回放操作'}
    </p>
    <div className="recording-guide__actions">
      <Button
        size="small"
        theme="default"
        variant="base"
        onClick={onSkip}
      >
        跳过
      </Button>
      <Button
        size="small"
        theme="primary"
        onClick={onReplay}
      >
        {fileHint ? '选择文件并复现' : '运行并复现'}
      </Button>
    </div>
  </div>
);

export const RecordControls: FC<Props> = ({ edited, targets, compileForReplay, onRevealAll, onRevealPanel }) => {
  const { compiled, compiling, controls, enabled, failedIds, panels, phase, primaryId, recordableIds, recording, recordingError } = useWorkspaceRecord();

  const replaying = phase === 'loading' || phase === 'playing';
  const running = Boolean(phase);

  const [confirming, setConfirming] = useState<'record' | 'delete'>();
  const [guideRecording, setGuideRecording] = useState(recording);

  const missing = recording && missingFiles(recording);
  const fileHint = missing && describeFiles(missing.counts);

  const fileInput = useRef<HTMLInputElement>(null);

  const labels = new Map(panels.map(({ id }, index) => [id, previewNumber(index + 1)]));
  const name = (id: number) => labels.get(id);

  const allPanelsReady = recordableIds.length === panels.length;
  const resetMessage = allPanelsReady ? '将重置全部面板' : `将重置面板 ${recordableIds.map(name).join('、')}`;
  const canRecord = !running && !edited && compiled && (enabled ? allPanelsReady : recordableIds.length > 0);

  const unavailable = panels.filter(panel => panel.version === 'latest' || failedIds.includes(panel.id));
  const canReplay = recording && !running && !compiling && (Boolean(compileForReplay) || compiled)
    && !unavailable.some(panel => targets.includes(panel.id) && (!compileForReplay || panel.version === 'latest'));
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

  function replayRecording(files?: FileList) {
    if (!canReplay) return;

    if (missing) {
      if (!files) {
        fileInput.current?.click();
        return;
      }

      if (!files.length) return;

      if (!supplyFiles(missing, files)) {
        MessagePlugin.warning(`请选择 ${fileHint}`);
        return;
      }
    }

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
      {phase && phase !== 'recording' && (
        <span
          className="comparison-toolbar__phase"
          role="status"
        >
          {replaying && <Loading size="1em" />}
          {phaseLabels[phase][1]}
        </span>
      )}
      {phase === 'recording' && <RecordCountdown />}
      {phase && (
        <Button
          disabled={phase === 'finishing'}
          size="small"
          theme="danger"
          variant="outline"
          onClick={() => controls.stopRecording()}
        >
          {phaseLabels[phase][0]}
        </Button>
      )}
      {!phase && recording && (
        <>
          {missing && (
            <input
              ref={fileInput}
              accept={missing.counts.has('') ? undefined : [...missing.counts.keys()].join(',')}
              hidden
              multiple={missing.total > 1}
              type="file"
              onChange={({ currentTarget }) => {
                if (currentTarget.files) replayRecording(currentTarget.files);
                currentTarget.value = '';
              }}
            />
          )}
          <Button
            className="comparison-toolbar__replay-button"
            disabled={!canReplay}
            size="small"
            tag="button"
            theme="primary"
            title={fileHint && `复现需要选择 ${fileHint}`}
            variant="outline"
            onClick={() => replayRecording()}
          >
            {fileHint ? '选择文件并复现' : '一键复现'}
          </Button>
          {showGuide && (
            <Guide
              current={0}
              steps={[{
                content: (
                  <GuideContent
                    fileHint={fileHint}
                    onReplay={() => replayRecording()}
                    onSkip={() => setGuideRecording(undefined)}
                  />
                ),
                element: '.comparison-toolbar__replay-button',
                placement: 'bottom-left',
                popupProps: { showArrow: true },
              }]}
            />
          )}
        </>
      )}
      {!phase && !(compileForReplay && recording && !edited) && (
        <Button
          disabled={!canRecord}
          size="small"
          tag="button"
          theme={recording ? 'default' : 'primary'}
          variant="outline"
          onClick={() => setConfirming('record')}
        >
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
        <Button
          size="small"
          theme="danger"
          variant="text"
          onClick={() => setConfirming('delete')}
        >
          删除录制
        </Button>
      )}
      {confirming === 'delete' && (
        <Dialog
          confirmBtn={{
            content: '确认',
            theme: 'danger',
          }}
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
          confirmBtn={{
            content: '开始录制',
            disabled: !canRecord,
          }}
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
            <p>{enabled ? `${resetMessage}，请在主面板 ${name(primaryId)} 操作。` : `${resetMessage}。`}</p>
            <p>{`${MAX_DURATION / 1000} 秒后自动结束。`}</p>
          </div>
        </Dialog>
      )}
    </div>
  );
};
