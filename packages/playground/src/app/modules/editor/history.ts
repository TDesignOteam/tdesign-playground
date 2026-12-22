// 历史保存完整源码版本，相邻重复内容不入栈
export function checkpoint(history: string[], source: string) {
  return history.at(-1) === source ? history : [...history, source];
}

export function previous(history: string[], draft: string) {
  return history.at(-1) === draft && history.length > 1 ? history.slice(0, -1) : history;
}
