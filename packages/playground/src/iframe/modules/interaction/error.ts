import { MAX_ERROR_LENGTH } from '@playground/common/protocol';

/**
 * 限制跨面板传输的异常信息并保留堆栈开头
 */
export function toSyncError(reason: unknown) {
  const error = new Error(String(reason instanceof Error ? reason.message : reason).slice(0, MAX_ERROR_LENGTH));

  if (reason instanceof Error) {
    error.name = String(reason.name).slice(0, 64);
    error.stack = typeof reason.stack === 'string' ? reason.stack.slice(0, MAX_ERROR_LENGTH) : undefined;
  }
  return error;
}
