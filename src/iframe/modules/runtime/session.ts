/**
 * 提供仅存在于当前预览文档的 sessionStorage
 */
export function createSessionStorage(): Storage {
  // 沙箱文档访问原生 sessionStorage 会抛出安全错误，改为内存实现
  const entries = new Map<string, string>();
  const storage: Storage = Object.create({
    get length() {
      return entries.size;
    },
    key(index: number) {
      return Array.from(entries.keys())[index >>> 0] ?? null;
    },
    getItem(key: string) {
      return entries.get(String(key)) ?? null;
    },
    setItem(key: string, value: string) {
      entries.set(String(key), String(value));
    },
    removeItem(key: string) {
      entries.delete(String(key));
    },
    clear() {
      entries.clear();
    },
  });

  return new Proxy(storage, {
    get(target, key, receiver) {
      if (Reflect.has(target, key)) return Reflect.get(target, key, receiver);
      return typeof key === 'string' ? entries.get(key) : undefined;
    },
    set(target, key, value) {
      if (typeof key !== 'string') return Reflect.set(target, key, value);
      entries.set(key, String(value));
      return true;
    },
    has(target, key) {
      return Reflect.has(target, key) || (typeof key === 'string' && entries.has(key));
    },
    deleteProperty(target, key) {
      if (typeof key === 'string') entries.delete(key);
      return Reflect.deleteProperty(target, key);
    },
    ownKeys(target) {
      const storedKeys = [...entries.keys()].filter(key => !Reflect.has(target, key));
      return [...Reflect.ownKeys(target), ...storedKeys];
    },
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && !Reflect.has(target, key) && entries.has(key)) {
        return { configurable: true, enumerable: true, writable: true, value: entries.get(key) };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
}
