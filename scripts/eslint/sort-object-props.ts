import perfectionist from 'eslint-plugin-perfectionist';
import ts from 'typescript';

import type { Rule } from 'eslint';
import type { SortObjectsOptions } from 'eslint-plugin-perfectionist';

type ParserServices = {
  program?: ts.Program;
  esTreeNodeToTSNodeMap?: ReadonlyMap<Rule.Node, ts.Node>;
};

const sortObjects = perfectionist.rules!['sort-objects'];

/**
 * 判断非空类型是否始终可调用
 */
function isCallable(type: ts.Type, checker: ts.TypeChecker): boolean {
  const constraint = checker.getBaseConstraintOfType(type) ?? type;
  const value = checker.getNonNullableType(constraint);

  if (value.isUnion()) {
    return value.types.every(member => isCallable(member, checker));
  }
  return checker.getSignaturesOfType(value, ts.SignatureKind.Call).length > 0;
}

/**
 * 按真实类型识别函数属性，并复用 Perfectionist 排序和修复对象成员
 */
export default {
  meta: {
    ...sortObjects.meta,
    docs: { description: '普通属性在前，函数属性在后，组内按字母排序' },
    schema: [],
  },

  create(context) {
    const { sourceCode } = context;
    const { program, esTreeNodeToTSNodeMap } = sourceCode.parserServices as ParserServices;

    if (!program || !esTreeNodeToTSNodeMap) {
      throw new Error('local/sort-object-props 需要启用 parserOptions.projectService');
    }

    const checker = program.getTypeChecker();
    const nodeMap = esTreeNodeToTSNodeMap;

    /**
     * 收集函数属性后按普通属性、函数属性分组排序
     */
    function sortMembers(node: Rule.Node) {
      if (node.type !== 'ObjectPattern' && node.type !== 'ObjectExpression') return;
      // 动态计算属性可能存在求值副作用，保留其原有顺序
      if (node.properties.some(property =>
        property.type === 'Property' && property.computed && property.key.type !== 'Literal')) return;

      const functions: string[] = [];
      const destructured = node.type === 'ObjectPattern';

      for (const property of node.properties) {
        if (property.type !== 'Property') continue;
        if (property.key.type !== 'Identifier' && property.key.type !== 'Literal') continue;

        const name = property.key.type === 'Identifier'
          ? property.key.name
          : String(property.key.value);
        const pattern = `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;

        // 对象方法在语法上就是函数，无需再读取返回值类型
        if (!destructured && 'method' in property && property.method) {
          functions.push(pattern);
          continue;
        }

        const target = destructured && property.value.type === 'AssignmentPattern'
          ? property.value.left
          : property.value;
        if (destructured && target.type !== 'Identifier') continue;

        const tsNode = nodeMap.get(target as Rule.Node);
        if (!tsNode || !isCallable(checker.getTypeAtLocation(tsNode), checker)) continue;

        functions.push(pattern);
      }

      const options: SortObjectsOptions = [{
        type: 'alphabetical',
        ignoreCase: true,
        groups: ['unknown', 'functions'],
        customGroups: [{
          groupName: 'functions',
          elementNamePattern: functions,
        }],
      }];
      // 每个对象独立提供类型分组，依赖关系、注释和修复范围由原规则处理
      const sortingContext: Rule.RuleContext = Object.create(context, { options: { value: options } });
      const listeners = sortObjects.create(sortingContext);
      const selector = destructured ? 'ObjectPattern:exit' : 'ObjectExpression:exit';
      listeners[selector]?.(node);
    }

    return {
      'ObjectPattern:exit': sortMembers,
      'ObjectExpression:exit': sortMembers,
    };
  },
} satisfies Rule.RuleModule;
