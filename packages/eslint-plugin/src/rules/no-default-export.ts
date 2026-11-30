import path from 'node:path';

import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { resolveModulePath } from './module-path.js';

/**
 * CHV013: named exports only inside modules; a default export lets every importer pick its own
 * name. Tool entry points outside modules (configs, ESLint formatters) may need a default export.
 */
export const noDefaultExport = createRule({
  name: 'chv013',
  meta: {
    type: 'problem',
    docs: { description: 'Named exports only (CHV013).' },
    schema: [],
    messages: { violation: chevronMessage('CHV013', 'no-default-export') },
  },
  defaultOptions: [],
  create(context) {
    if (resolveModulePath(context.filename) === undefined) {
      return {};
    }
    const fileName = path.basename(context.filename);
    const report = (node: TSESTree.Node, name: string | undefined): void => {
      context.report({
        node,
        messageId: 'violation',
        data: {
          finding: `Default export in '${fileName}'`,
          fix:
            name === undefined
              ? 'Give the declaration a name and export it with a named export'
              : `Use a named export '${name}'`,
        },
      });
    };

    return {
      ExportDefaultDeclaration(node: TSESTree.ExportDefaultDeclaration): void {
        const declaration = node.declaration;
        const name =
          (declaration.type === 'ClassDeclaration' || declaration.type === 'FunctionDeclaration') &&
          declaration.id !== null
            ? `export ${declaration.type === 'ClassDeclaration' ? 'class' : 'function'} ${declaration.id.name}`
            : undefined;
        report(node, name);
      },
      ExportSpecifier(node: TSESTree.ExportSpecifier): void {
        if (node.exported.type === 'Identifier' && node.exported.name === 'default') {
          const local = node.local.type === 'Identifier' ? node.local.name : undefined;
          report(node, local === undefined ? undefined : `export { ${local} }`);
        }
      },
    };
  },
});
