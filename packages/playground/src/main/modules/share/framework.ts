import { tsxLanguage } from '@codemirror/lang-javascript';
import { vueLanguage } from '@codemirror/lang-vue';

import type { Framework } from '../../../common/framework';

/**
 * 复用编辑器的语法树识别静态导入，无法区分的 Vue 单文件组件交由链接参数指定
 */
export function inferFramework(source: string): Framework | undefined {
  const withoutComments = source.replace(/<!--[^]*?-->/g, '').trimStart();
  const singleFile = /^<(?:template|script|style)(?:\s|>)/.test(withoutComments);
  const tree = (singleFile ? vueLanguage : tsxLanguage).parser.parse(source);
  const scripts = singleFile ? [] : [tree.topNode];
  const detected = new Set<Framework>();

  if (singleFile) {
    for (const element of tree.topNode.getChildren('Element')) {
      const tag = element.getChild('OpenTag');
      const name = tag?.getChild('TagName');
      if (!tag || !name || source.slice(name.from, name.to) !== 'script') continue;

      const setup = tag.getChildren('Attribute').some((attribute) => {
        const name = attribute.getChild('AttributeName');
        return name && source.slice(name.from, name.to) === 'setup';
      });
      if (setup) detected.add('vue-next');

      const script = element.getChild('Script');
      if (script) scripts.push(script);
    }
  }

  for (const script of scripts) {
    for (const statement of script.getChildren('ImportDeclaration')) {
      const literal = statement.getChild('String');
      if (!literal) continue;

      const name = source.slice(literal.from + 1, literal.to - 1);

      if (name === 'react' || name === 'react-dom' || name.startsWith('react/') || name.startsWith('react-dom/')) {
        detected.add('react');
      }

      for (const framework of ['react', 'vue', 'vue-next'] as const) {
        const library = 'tdesign-' + framework;

        if (name === library || name.startsWith(library + '/') || name.startsWith('@' + library + '/')) {
          detected.add(framework);
        }
      }
    }
  }

  if (detected.size > 1) return;
  if (detected.size) return [...detected][0];
  // 最早的分享仅支持 React。Vue 2 和 Vue 3 共用的模板语法不能作为版本依据
  return singleFile ? undefined : 'react';
}
