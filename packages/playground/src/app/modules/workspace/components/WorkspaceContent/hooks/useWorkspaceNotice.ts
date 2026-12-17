import { useEffect, useState } from 'react';

import { useProject } from '@app/project';

const messages = {
  sandbox: '代码沙盒 · 敏感框点击填入或清空模拟值，请勿输入真实信息。',
  share: '请先检查源码和依赖，确认可信后再运行。请勿输入密码或密钥。',
};

function remember(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // 浏览器禁用存储时，仍允许在当前工作区关闭提示。
  }
}

export function useWorkspaceNotice(blocked: boolean, pendingShare: boolean) {
  const { storagePrefix } = useProject();
  const kind = blocked ? 'share' : 'sandbox';
  const key = `${storagePrefix}-notice-${kind}`;
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(key) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (kind === 'sandbox' && visible) remember(key);
  }, [key, kind, visible]);

  const active = !blocked || pendingShare;

  return {
    message: active && visible ? messages[kind] : undefined,
    showSafetyHelp: active && !visible,
    close() {
      remember(key);
      setVisible(false);
    },
  };
}
