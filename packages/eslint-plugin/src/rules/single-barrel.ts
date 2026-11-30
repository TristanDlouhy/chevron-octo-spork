import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { resolveModulePath } from './module-path.js';

/**
 * CHV014: one `index.ts` per module, in the module root, holding named re-exports only and never
 * re-exporting an implementation file. Both parts follow from the linted file and its path.
 */
export const singleBarrel = createRule({
  name: 'chv014',
  meta: {
    type: 'problem',
    docs: { description: 'index.ts only at the module root, re-exports only (CHV014).' },
    schema: [],
    messages: { violation: chevronMessage('CHV014', 'single-barrel') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    if (modulePath?.segments[modulePath.segments.length - 1] !== 'index.ts') {
      return {};
    }
    const rootIndex = `${modulePath.moduleName}/index.ts`;
    if (modulePath.segments.length > 1) {
      const relative = modulePath.segments.join('/');
      return {
        Program(program): void {
          context.report({
            node: program,
            loc: { line: 1, column: 0 },
            messageId: 'violation',
            data: {
              finding: `'${relative}' is a barrel below the module root`,
              fix: `Delete it; export public API only from '${rootIndex}'`,
            },
          });
        },
      };
    }

    const reportStatement = (node: TSESTree.Node, finding: string, fix: string): void => {
      context.report({ node, messageId: 'violation', data: { finding, fix } });
    };

    return {
      Program(program: TSESTree.Program): void {
        for (const statement of program.body) {
          if (statement.type === 'ExportAllDeclaration') {
            reportStatement(
              statement,
              `'${rootIndex}' uses 'export *'`,
              "List the public names explicitly with 'export { … } from' or 'export type { … } from'",
            );
            continue;
          }
          if (statement.type !== 'ExportNamedDeclaration' || statement.source === null) {
            reportStatement(
              statement,
              `'${rootIndex}' contains code other than re-exports`,
              "Keep only 'export { … } from' and 'export type { … } from' statements; move logic into its layer",
            );
            continue;
          }
          if (/\.impl(?:\.[cm]?[jt]s)?$/.test(statement.source.value)) {
            reportStatement(
              statement.source,
              `'${rootIndex}' re-exports implementation file '${statement.source.value}'`,
              "Export the contract interface instead; implementations are wired in '<module>.module.ts'",
            );
          }
        }
      },
    };
  },
});
