import path from 'node:path';

import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { resolveModulePath, resolveRelativeImport } from './module-path.js';

/** CHV031: code outside a module reaches it only through the module's index.ts. */
export const modulePublicApi = createRule({
  name: 'chv031',
  meta: {
    type: 'problem',
    docs: { description: "Other modules are imported only via their 'index.ts' (CHV031)." },
    schema: [],
    messages: { violation: chevronMessage('CHV031', 'module-public-api') },
  },
  defaultOptions: [],
  create(context) {
    const importer = resolveModulePath(context.filename);

    function checkSource(source: TSESTree.StringLiteral): void {
      const resolved = resolveRelativeImport(context.filename, source.value);
      const target = resolved === undefined ? undefined : resolveModulePath(resolved);
      if (
        target === undefined ||
        target.moduleRoot === importer?.moduleRoot ||
        (target.segments.length === 1 && target.segments[0] === 'index.ts')
      ) {
        return;
      }
      const relative = path
        .relative(path.dirname(context.filename), target.moduleRoot)
        .split(path.sep)
        .join('/');
      const suggestion = `${relative.startsWith('.') ? relative : `./${relative}`}/index.js`;
      context.report({
        node: source,
        messageId: 'violation',
        data: {
          finding: `Deep import '${source.value}' into module '${target.moduleName}'`,
          fix: `Import from '${suggestion}' and add the export to its index.ts if missing`,
        },
      });
    }

    return {
      ImportDeclaration(node: TSESTree.ImportDeclaration): void {
        checkSource(node.source);
      },
      ExportNamedDeclaration(node: TSESTree.ExportNamedDeclaration): void {
        if (node.source !== null) {
          checkSource(node.source);
        }
      },
      ExportAllDeclaration(node: TSESTree.ExportAllDeclaration): void {
        checkSource(node.source);
      },
    };
  },
});
