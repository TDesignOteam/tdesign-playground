import { isBlock, isExpressionStatement, isIterationStatement, isStatement, isStringLiteral, NodeFlags, visitEachChild } from 'typescript';

import type { Node, SourceFile, TransformerFactory } from 'typescript';

/**
 * 在示例循环体开头检查同步执行时间，保持标签、continue 和单语句循环的语义。
 */
export const guardLoops: TransformerFactory<SourceFile> = context => (source) => {
  const { factory } = context;
  const check = factory.createUniqueName('__checkLoop');
  let used = false;

  function visit(node: Node): Node {
    if (!isIterationStatement(node, false)) return visitEachChild(node, visit, context);

    used = true;
    return visitEachChild(node, (child) => {
      const updated = visit(child);
      if (child !== node.statement || !isStatement(updated)) return updated;

      const call = factory.createExpressionStatement(factory.createCallExpression(check, undefined, []));

      return isBlock(updated)
        ? factory.updateBlock(updated, [call, ...updated.statements])
        : factory.createBlock([call, updated]);
    }, context);
  }

  const result = visitEachChild(source, visit, context);
  if (!used) return result;

  // 沙盒通过 CommonJS 模块提供检查函数。避开用户声明，保留开头的严格模式指令。
  const statements = [...result.statements];
  const index = statements.findIndex(node => !isExpressionStatement(node) || !isStringLiteral(node.expression));
  const guard = factory.createPropertyAccessExpression(factory.createIdentifier('module'), 'checkLoop');
  const declaration = factory.createVariableDeclaration(check, undefined, undefined, guard);
  statements.splice(index, 0, factory.createVariableStatement(undefined, factory.createVariableDeclarationList([declaration], NodeFlags.Const)));
  return factory.updateSourceFile(result, statements);
};
