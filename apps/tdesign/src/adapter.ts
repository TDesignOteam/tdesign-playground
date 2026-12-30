import type { Environment } from '@tdesign/playground/common';

export const controls = {
  disabled: '.t-is-disabled',
  hoverRegion: '.t-tree-select',
  leaving: '.t-popup--animation-leave,.t-popup--animation-leave-active,.t-popup--animation-leave-to',
  select: '.t-select__wrap',
};

export function prepareLibrary(value: unknown, framework: Environment['framework'], version: string) {
  const library = value as Record<string, unknown>;
  if (!library?.Button) throw new Error('CDN 文件未导出 TDesign 组件。');
  // Vue 插件的默认导入依赖产物原有的模块标识
  return {
    exports: framework === 'react'
      ? {
          ...library,
          version,
        }
      : Object.assign(library, { version }),
    plugin: library.default,
  };
}

export function formLabel(element: Element) {
  if (!element.matches('input,select,textarea,' + controls.select)) return;
  return element.closest('.t-form__item')?.querySelector('.t-form__label')?.textContent;
}
