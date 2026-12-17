// 当前版本单独保留，最多回退五次。未满一秒的修改不占历史名额。
export function checkpoint(history: string[], source: string) {
  return history.at(-1) === source ? history : [...history.slice(-5), source];
}

export function previous(history: string[], draft: string) {
  return history.at(-1) === draft && history.length > 1 ? history.slice(0, -1) : history.slice(-5);
}
