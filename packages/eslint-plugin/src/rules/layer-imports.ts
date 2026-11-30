import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import {
  fileRole,
  resolveModulePath,
  resolveRelativeImport,
  type FileRole,
  type ModulePath,
} from './module-path.js';

/** Target of an import as seen from the importing module. */
type TargetRole = FileRole | 'foreign-index';

type Allowance = 'yes' | 'type-only' | 'own-contract';

type MatrixRow = {
  readonly allowed: Readonly<Partial<Record<TargetRole, Allowance>>>;
  readonly fix: string;
};

/** RULES.md CHV030, row imports column. Missing entries are forbidden. */
const MATRIX: Readonly<Record<FileRole, MatrixRow>> = {
  domain: {
    allowed: { domain: 'yes' },
    fix: 'Domain code depends only on domain; move the dependency behind a port',
  },
  ports: {
    allowed: { domain: 'yes' },
    fix: 'Ports use only domain types',
  },
  'services-contract': {
    allowed: { domain: 'yes', ports: 'type-only' },
    fix: "Service contracts use domain types and 'import type' of port error types only",
  },
  'services-impl': {
    allowed: { domain: 'yes', ports: 'yes', 'services-contract': 'own-contract' },
    fix: 'Services depend only on domain and ports; move orchestration into a use case',
  },
  'use-cases-contract': {
    allowed: { domain: 'yes', ports: 'type-only', 'services-contract': 'type-only' },
    fix: "Use case contracts use domain types and 'import type' of port and service error types only",
  },
  'use-cases-impl': {
    allowed: {
      domain: 'yes',
      ports: 'yes',
      'services-contract': 'yes',
      'use-cases-contract': 'own-contract',
      'foreign-index': 'type-only',
    },
    fix: "Use cases depend on domain, ports, service contracts and their own contract; use other modules' use cases via 'import type' from their index.ts",
  },
  adapters: {
    allowed: { domain: 'yes', ports: 'yes', 'use-cases-contract': 'yes' },
    fix: 'Adapters depend on domain, ports and use case contracts; receive instances via the constructor',
  },
  module: {
    allowed: {
      domain: 'yes',
      ports: 'yes',
      'services-contract': 'yes',
      'services-impl': 'yes',
      'use-cases-contract': 'yes',
      'use-cases-impl': 'yes',
      adapters: 'yes',
      'foreign-index': 'yes',
    },
    fix: 'The composition root imports from its own module and from index.ts of other modules',
  },
  index: {
    allowed: {
      domain: 'yes',
      ports: 'yes',
      'services-contract': 'yes',
      'use-cases-contract': 'yes',
      adapters: 'yes',
      module: 'yes',
    },
    fix: 'index.ts re-exports domain types, contracts, adapters and the module function only',
  },
};

const LABELS: Readonly<Record<TargetRole, string>> = {
  domain: "'domain'",
  ports: "'ports'",
  'services-contract': "'services' (interface)",
  'services-impl': "'services' (impl)",
  'use-cases-contract': "'use-cases' (interface)",
  'use-cases-impl': "'use-cases' (impl)",
  adapters: "'adapters'",
  module: 'the composition root',
  index: "the module's own index.ts",
  'foreign-index': "another module's index.ts",
};

function targetRole(importer: ModulePath, target: ModulePath | undefined): TargetRole | undefined {
  if (target === undefined) {
    return undefined;
  }
  if (target.moduleRoot !== importer.moduleRoot) {
    // Deep imports into another module are CHV031's finding.
    return target.segments.length === 1 && target.segments[0] === 'index.ts'
      ? 'foreign-index'
      : undefined;
  }
  return fileRole(target);
}

function isTypeOnly(
  node:
    TSESTree.ImportDeclaration | TSESTree.ExportNamedDeclaration | TSESTree.ExportAllDeclaration,
): boolean {
  if (node.type === 'ImportDeclaration') {
    return (
      node.importKind === 'type' ||
      (node.specifiers.length > 0 &&
        node.specifiers.every(
          (specifier: TSESTree.ImportClause) =>
            specifier.type === 'ImportSpecifier' && specifier.importKind === 'type',
        ))
    );
  }
  if (node.type === 'ExportAllDeclaration') {
    return node.exportKind === 'type';
  }
  return (
    node.exportKind === 'type' ||
    (node.specifiers.length > 0 &&
      node.specifiers.every(
        (specifier: TSESTree.ExportSpecifier) => specifier.exportKind === 'type',
      ))
  );
}

/** CHV030: imports inside a module follow the fixed layer matrix of RULES.md. */
export const layerImports = createRule({
  name: 'chv030',
  meta: {
    type: 'problem',
    docs: { description: 'Fixed import matrix between layers (CHV030).' },
    schema: [],
    messages: { violation: chevronMessage('CHV030', 'layer-imports') },
  },
  defaultOptions: [],
  create(context) {
    const importer = resolveModulePath(context.filename);
    const role = importer === undefined ? undefined : fileRole(importer);
    if (importer === undefined || role === undefined) {
      return {};
    }
    const row = MATRIX[role];
    const ownContract = context.filename.replace(/\.impl\.ts$/, '.ts');

    function checkSource(
      node:
        | TSESTree.ImportDeclaration
        | TSESTree.ExportNamedDeclaration
        | TSESTree.ExportAllDeclaration,
      source: TSESTree.StringLiteral,
    ): void {
      if (importer === undefined || role === undefined) {
        return;
      }
      const resolved = resolveRelativeImport(context.filename, source.value);
      const target = targetRole(
        importer,
        resolved === undefined ? undefined : resolveModulePath(resolved),
      );
      if (target === undefined) {
        return;
      }
      // Imports of '*.impl.ts' are CHV025's (and in index.ts CHV014's) finding.
      if (target === 'services-impl' || target === 'use-cases-impl') {
        return;
      }
      const allowance = row.allowed[target];
      const importerLabel =
        role === 'index' ? "'index.ts'" : role === 'module' ? LABELS.module : LABELS[role];
      if (
        allowance === 'yes' ||
        (allowance === 'type-only' && isTypeOnly(node)) ||
        (allowance === 'own-contract' && resolved === ownContract)
      ) {
        return;
      }
      const finding =
        allowance === 'type-only'
          ? `${importerLabel} may only 'import type' from ${LABELS[target]} ('${source.value}')`
          : allowance === 'own-contract'
            ? `${importerLabel} may import only its own contract from ${LABELS[target]}, not '${source.value}'`
            : `${importerLabel} must not import ${LABELS[target]} ('${source.value}')`;
      context.report({ node: source, messageId: 'violation', data: { finding, fix: row.fix } });
    }

    return {
      ImportDeclaration(node: TSESTree.ImportDeclaration): void {
        checkSource(node, node.source);
      },
      ExportNamedDeclaration(node: TSESTree.ExportNamedDeclaration): void {
        if (node.source !== null) {
          checkSource(node, node.source);
        }
      },
      ExportAllDeclaration(node: TSESTree.ExportAllDeclaration): void {
        checkSource(node, node.source);
      },
    };
  },
});
