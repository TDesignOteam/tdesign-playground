/**
 * 保留原始堆栈，仅传输可跨预览通道复制的异常信息
 */
export function toSyncError(reason: unknown) {
  const error = new Error(reason instanceof Error ? reason.message : String(reason));

  if (reason instanceof Error) {
    error.name = reason.name;
    error.stack = reason.stack;
  }
  return error;
}
