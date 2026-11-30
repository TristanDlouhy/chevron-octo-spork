import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { fileRole, resolveModulePath } from './module-path.js';

const CORE_ROLES = new Set([
  'domain',
  'ports',
  'services-contract',
  'services-impl',
  'use-cases-contract',
  'use-cases-impl',
]);

const FIX_THROW =
  "Return err({ type: '<ErrorName>', … }) and add the error to the function's Result type";

type FunctionNode =
  TSESTree.FunctionDeclaration | TSESTree.FunctionExpression | TSESTree.ArrowFunctionExpression;

/** CHV040: no `throw`, `Promise.reject` or `async` in domain, ports, services and use cases. */
export const noThrowInCore = createRule({
  name: 'chv040',
  meta: {
    type: 'problem',
    docs: { description: "No 'throw' in the core (CHV040)." },
    schema: [],
    messages: { violation: chevronMessage('CHV040', 'no-throw-in-core') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    const role = modulePath === undefined ? undefined : fileRole(modulePath);
    if (modulePath === undefined || role === undefined || !CORE_ROLES.has(role)) {
      return {};
    }
    const relative = modulePath.segments.join('/');
    const report = (node: TSESTree.Node, finding: string, fix: string): void => {
      context.report({ node, messageId: 'violation', data: { finding, fix } });
    };
    const checkAsync = (node: FunctionNode): void => {
      if (node.async) {
        report(
          node,
          `'async' function in '${relative}'`,
          "Return 'ResultAsync<T, E>' (e.g. via 'ResultAsync.fromSafePromise' or 'andThen') instead of an async function that can reject",
        );
      }
    };

    return {
      ThrowStatement(node: TSESTree.ThrowStatement): void {
        report(node, `'throw' in '${relative}'`, FIX_THROW);
      },
      CallExpression(node: TSESTree.CallExpression): void {
        const callee = node.callee;
        if (
          callee.type === 'MemberExpression' &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'Promise' &&
          callee.property.type === 'Identifier' &&
          callee.property.name === 'reject'
        ) {
          report(node, `'Promise.reject' in '${relative}'`, FIX_THROW);
        }
      },
      FunctionDeclaration: checkAsync,
      FunctionExpression: checkAsync,
      ArrowFunctionExpression: checkAsync,
    };
  },
});
