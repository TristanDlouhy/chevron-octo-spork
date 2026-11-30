import path from 'node:path';

import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { mainDeclaration, resolveModulePath, type MainDeclaration } from './module-path.js';

type ExportKind = MainDeclaration['kind'] | 'type' | 'enum' | 'variable' | 're-export';

type ExportedName = {
  readonly name: string;
  readonly kind: ExportKind;
  readonly node: TSESTree.Node;
};

function declarationKind(node: TSESTree.Node): ExportKind | undefined {
  switch (node.type) {
    case 'TSInterfaceDeclaration':
      return 'interface';
    case 'ClassDeclaration':
      return 'class';
    case 'FunctionDeclaration':
    case 'TSDeclareFunction':
      return 'function';
    case 'TSTypeAliasDeclaration':
      return 'type';
    case 'TSEnumDeclaration':
      return 'enum';
    case 'VariableDeclaration':
      return 'variable';
    default:
      return undefined;
  }
}

function declaredNames(node: TSESTree.Node): string[] {
  if (node.type === 'VariableDeclaration') {
    return node.declarations.flatMap((declarator: TSESTree.VariableDeclarator) =>
      declarator.id.type === 'Identifier' ? [declarator.id.name] : [],
    );
  }
  if ('id' in node && node.id !== null && node.id !== undefined && node.id.type === 'Identifier') {
    return [node.id.name];
  }
  return [];
}

/** Top-level declarations by name, so that `export { x }` can be resolved to its kind. */
function localDeclarations(program: TSESTree.Program): Map<string, ExportKind> {
  const locals = new Map<string, ExportKind>();
  for (const statement of program.body) {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    const kind = node === null ? undefined : declarationKind(node);
    if (node !== null && kind !== undefined) {
      for (const name of declaredNames(node)) {
        locals.set(name, kind);
      }
    }
  }
  return locals;
}

function exportedNames(program: TSESTree.Program): ExportedName[] {
  const locals = localDeclarations(program);
  const exported: ExportedName[] = [];
  for (const statement of program.body) {
    if (statement.type !== 'ExportNamedDeclaration') {
      continue;
    }
    const declaration = statement.declaration;
    const kind = declaration === null ? undefined : declarationKind(declaration);
    if (declaration !== null && kind !== undefined) {
      for (const name of declaredNames(declaration)) {
        exported.push({ name, kind, node: declaration });
      }
    }
    for (const specifier of statement.specifiers) {
      if (specifier.exported.type !== 'Identifier' || specifier.local.type !== 'Identifier') {
        continue;
      }
      const localKind = statement.source === null ? locals.get(specifier.local.name) : 're-export';
      exported.push({
        name: specifier.exported.name,
        kind: localKind ?? 'variable',
        node: specifier,
      });
    }
  }
  return exported;
}

/**
 * CHV012: the main declaration of a module file follows from its name, and contract files export
 * only types that carry the same prefix besides it. Implementation and adapter files export only
 * their class.
 */
export const declarationNaming = createRule({
  name: 'chv012',
  meta: {
    type: 'problem',
    docs: { description: 'Main declaration name follows from the file name (CHV012).' },
    schema: [],
    messages: { violation: chevronMessage('CHV012', 'declaration-naming') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    const expected = modulePath === undefined ? undefined : mainDeclaration(modulePath);
    if (expected === undefined) {
      return {};
    }
    const fileName = path.basename(context.filename);

    return {
      Program(program: TSESTree.Program): void {
        const exported = exportedNames(program);
        const main = exported.find(
          (entry: ExportedName) => entry.name === expected.name && entry.kind === expected.kind,
        );
        if (main === undefined) {
          const candidates = exported.filter((entry: ExportedName) => entry.kind === expected.kind);
          const found = candidates[0];
          context.report({
            node: found?.node ?? program,
            loc: found === undefined ? { line: 1, column: 0 } : found.node.loc,
            messageId: 'violation',
            data: {
              finding: `'${fileName}' must export ${expected.kind} '${expected.name}', found ${
                found === undefined ? 'none' : `'${found.name}'`
              }`,
              fix:
                found === undefined
                  ? `Export ${expected.kind} '${expected.name}'`
                  : `Rename the ${expected.kind} to '${expected.name}'`,
            },
          });
        }
        for (const entry of exported) {
          if (entry === main || (main === undefined && entry.kind === expected.kind)) {
            continue;
          }
          const allowed =
            expected.typePrefix !== undefined &&
            (entry.kind === 'type' || entry.kind === 'interface') &&
            entry.name.startsWith(expected.typePrefix);
          if (allowed) {
            continue;
          }
          context.report({
            node: entry.node,
            messageId: 'violation',
            data: {
              finding: `'${fileName}' exports '${entry.name}' besides ${expected.kind} '${expected.name}'`,
              fix:
                expected.typePrefix === undefined
                  ? `Export only '${expected.name}'; move shared types and functions to 'domain/'`
                  : `Export only types named '${expected.typePrefix}…' here; move everything else to 'domain/'`,
            },
          });
        }
      },
    };
  },
});
