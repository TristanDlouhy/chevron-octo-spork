import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { classifyContractFile, mainDeclaration, resolveModulePath } from './module-path.js';

const FIX_INTERFACE = 'interfaces are reserved for ports, services and use cases';

/**
 * CHV022: `interface` marks an abstraction boundary and nothing else. Contract files declare one
 * interface (the contract), all other data, error, input and output types are `type` aliases, and
 * `domain/` holds no classes.
 */
export const interfaceForContractsOnly = createRule({
  name: 'chv022',
  meta: {
    type: 'problem',
    docs: { description: "'interface' only for contracts, data is 'type' (CHV022)." },
    schema: [],
    messages: { violation: chevronMessage('CHV022', 'interface-for-contracts-only') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    if (modulePath === undefined) {
      return {};
    }
    const relative = modulePath.segments.join('/');
    const fileName = modulePath.segments[modulePath.segments.length - 1] ?? '';
    const isTest = fileName.endsWith('.test.ts');
    const layer = modulePath.segments.length === 2 ? modulePath.segments[0] : undefined;
    const isContractFile =
      !isTest &&
      (/\.port\.ts$/.test(fileName) || classifyContractFile(fileName)?.role === 'contract');
    const contractName = isContractFile ? mainDeclaration(modulePath)?.name : undefined;
    const interfaces: TSESTree.TSInterfaceDeclaration[] = [];

    return {
      TSInterfaceDeclaration(node: TSESTree.TSInterfaceDeclaration): void {
        interfaces.push(node);
      },
      ClassDeclaration(node: TSESTree.ClassDeclaration): void {
        if (layer === 'domain' && !isTest) {
          context.report({
            node: node.id ?? node,
            messageId: 'violation',
            data: {
              finding: `'class ${node.id?.name ?? '<anonymous>'}' in '${relative}'`,
              fix: "Use a 'type' for the data and pure functions for the behaviour; classes belong in '*.impl.ts' and 'adapters/'",
            },
          });
        }
      },
      'Program:exit'(): void {
        const hasContract = interfaces.some(
          (node: TSESTree.TSInterfaceDeclaration) => node.id.name === contractName,
        );
        for (const node of interfaces) {
          // A misnamed contract is CHV012's finding, not a second one here.
          const allowed =
            isContractFile &&
            (node.id.name === contractName || (!hasContract && interfaces.length === 1));
          if (!allowed) {
            context.report({
              node: node.id,
              messageId: 'violation',
              data: {
                finding: `'interface ${node.id.name}' in '${relative}'`,
                fix: `Use 'type ${node.id.name} = { … }'; ${FIX_INTERFACE}`,
              },
            });
          }
        }
      },
    };
  },
});
