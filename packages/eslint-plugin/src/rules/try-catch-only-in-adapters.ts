import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { resolveModulePath } from './module-path.js';

const FIX =
  'Let the port return a Result; catch exceptions only in the adapter that calls the throwing library';

/** CHV041: `try`/`catch`/`finally` and `.catch(…)` only in `adapters/`. */
export const tryCatchOnlyInAdapters = createRule({
  name: 'chv041',
  meta: {
    type: 'problem',
    docs: { description: "'try'/'catch' only in adapters (CHV041)." },
    schema: [],
    messages: { violation: chevronMessage('CHV041', 'try-catch-only-in-adapters') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    const fileName = modulePath?.segments[modulePath.segments.length - 1] ?? '';
    if (
      modulePath === undefined ||
      modulePath.segments[0] === 'adapters' ||
      fileName.endsWith('.test.ts')
    ) {
      return {};
    }
    const relative = modulePath.segments.join('/');

    return {
      TryStatement(node: TSESTree.TryStatement): void {
        context.report({
          node,
          messageId: 'violation',
          data: { finding: `'try' block in '${relative}'`, fix: FIX },
        });
      },
      'CallExpression > MemberExpression.callee[computed=false] > Identifier.property[name="catch"]'(
        node: TSESTree.Identifier,
      ): void {
        context.report({
          node,
          messageId: 'violation',
          data: { finding: `'.catch(…)' in '${relative}'`, fix: FIX },
        });
      },
    };
  },
});
