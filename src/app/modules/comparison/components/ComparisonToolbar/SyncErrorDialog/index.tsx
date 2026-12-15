import { useState } from 'react';
import { Dialog } from 'tdesign-react';

import type { FC } from 'react';

interface Props {
  panels: { label: string; value: number }[];
  onRestart: () => void;
}

export const SyncErrorDialog: FC<Props> = ({ panels, onRestart }) => {
  const [dismissedIds, setDismissedIds] = useState<number[]>([]);

  const visible = panels.some(({ value }) => !dismissedIds.includes(value));
  const labels = panels.map(({ label }) => label).join('、');

  return (
    <Dialog
      cancelBtn="暂不处理"
      confirmBtn="重新同步"
      destroyOnClose
      header="操作同步失败"
      placement="center"
      theme="warning"
      visible={visible}
      width="min(480px, calc(100vw - 32px))"
      onClose={() => setDismissedIds(panels.map(({ value }) => value))}
      onConfirm={onRestart}
    >
      <div className="flex flex-col gap-td-3 max-h-[40dvh] wrap-anywhere overflow-auto">
        <p className="font-medium text-td-primary">{`面板 ${labels} 已暂停同步`}</p>
        <p className="text-td-secondary">重新同步会将所有预览重置为初始状态。</p>
      </div>
    </Dialog>
  );
};
