import path from 'node:path';

import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';

const IMPL_SOURCE = /\.impl(?:\.[cm]?[jt]s)?$/;

/** CHV025: only `<module>.module.ts` and tests import `*.impl.ts`; everything else uses contracts. */
export const implOnlyInCompositionRoot = createRule({
  name: 'chv025',
  meta: {
    type: 'problem',
    docs: { description: "'*.impl.ts' is imported only by the composition root (CHV025)." },
    schema: [],
    messages: { violation: chevronMessage('CHV025', 'impl-only-in-composition-root') },
  },
  defaultOptions: [],
  create(context) {
    const fileName = path.basename(context.filename);
    if (fileName.endsWith('.test.ts') || /\.module\.ts$/.test(fileName)) {
      return {};
    }
    return {
      ImportDeclaration(node: TSESTree.ImportDeclaration): void {
        const source = node.source.value;
        if (!IMPL_SOURCE.test(source)) {
          return;
        }
        const contract = source.replace(/\.impl(?=(?:\.[cm]?[jt]s)?$)/, '');
        context.report({
          node: node.source,
          messageId: 'violation',
          data: {
            finding: `'${fileName}' imports '${source}'`,
            fix: `Import the interface from '${contract}' and receive the instance via the constructor`,
          },
        });
      },
    };
  },
});
