import type { TSESLint, TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { fileRole, resolveModulePath } from './module-path.js';

/** The configured Result library is the only package allowed in the core (RULES.md CHV033). */
const RESULT_LIBRARY = 'neverthrow';

/** Global I/O and time sources and the port that replaces each. */
const GLOBAL_SOURCES: ReadonlyMap<string, string> = new Map([
  ['fetch', 'HttpClient'],
  ['process', 'Config'],
  ['console', 'Logger'],
  ['setTimeout', 'Scheduler'],
  ['setInterval', 'Scheduler'],
  ['setImmediate', 'Scheduler'],
  ['performance', 'Clock'],
  ['crypto', 'IdGenerator'],
]);

/**
 * CHV033: domain, ports, services and use cases stay free of packages, Node builtins and global
 * I/O or time sources. Only adapters and the composition root touch the outside world.
 */
export const pureCore = createRule({
  name: 'chv033',
  meta: {
    type: 'problem',
    docs: { description: 'No packages, builtins or global I/O outside adapters (CHV033).' },
    schema: [],
    messages: { violation: chevronMessage('CHV033', 'pure-core') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    const role = modulePath === undefined ? undefined : fileRole(modulePath);
    if (role === undefined || role === 'adapters' || role === 'module') {
      return {};
    }
    const layer = role === 'index' ? 'index.ts' : (modulePath?.segments[0] ?? '');
    const report = (node: TSESTree.Node, finding: string, fix: string): void => {
      context.report({ node, messageId: 'violation', data: { finding, fix } });
    };
    const portFix = (port: string): string =>
      `Define a port (e.g. '${port}') and implement it in an adapter`;

    /** True if `name` is not declared in the file (it resolves to a global). */
    function isGlobal(node: TSESTree.Node, name: string): boolean {
      let scope: TSESLint.Scope.Scope | null = context.sourceCode.getScope(node);
      while (scope !== null) {
        const variable = scope.set.get(name);
        if (variable !== undefined) {
          return variable.defs.length === 0;
        }
        scope = scope.upper;
      }
      return true;
    }

    function checkSource(source: TSESTree.StringLiteral): void {
      const value = source.value;
      if (value.startsWith('.') || value === RESULT_LIBRARY) {
        return;
      }
      report(
        source,
        `'${value}' imported in '${layer}'`,
        `Define a port for what '${value}' provides and implement it in an adapter`,
      );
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
      Identifier(node: TSESTree.Identifier): void {
        const parent = node.parent;
        const isPropertyName =
          (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) ||
          (parent.type === 'Property' && parent.key === node && !parent.computed) ||
          parent.type === 'TSQualifiedName' ||
          parent.type === 'TSPropertySignature' ||
          parent.type === 'PropertyDefinition' ||
          parent.type === 'MethodDefinition' ||
          parent.type === 'TSMethodSignature';
        if (isPropertyName || !isGlobal(node, node.name)) {
          return;
        }
        const port = GLOBAL_SOURCES.get(node.name);
        if (port !== undefined) {
          report(node, `Global '${node.name}' used in '${layer}'`, portFix(port));
          return;
        }
        const isNewDate =
          node.name === 'Date' && parent.type === 'NewExpression' && parent.arguments.length === 0;
        const member =
          parent.type === 'MemberExpression' && parent.object === node && !parent.computed
            ? `${node.name}.${parent.property.type === 'Identifier' ? parent.property.name : ''}`
            : undefined;
        if (isNewDate || member === 'Date.now') {
          report(
            node,
            `'${isNewDate ? 'new Date()' : 'Date.now()'}' used in '${layer}'`,
            portFix('Clock'),
          );
        } else if (member === 'Math.random') {
          report(node, `'Math.random()' used in '${layer}'`, portFix('RandomSource'));
        }
      },
    };
  },
});
