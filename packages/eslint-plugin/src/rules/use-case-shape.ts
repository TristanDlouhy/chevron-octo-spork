import type { TSESTree } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { classifyContractFile, pascalCase, resolveModulePath } from './module-path.js';

const RESULT_TYPES = new Set(['Result', 'ResultAsync']);

function memberName(member: TSESTree.TypeElement): string {
  if ('key' in member && member.key.type === 'Identifier') {
    return member.key.name;
  }
  return member.type === 'TSCallSignatureDeclaration' ? '<call>' : '<member>';
}

function referenceName(node: TSESTree.TypeNode | undefined): string | undefined {
  return node?.type === 'TSTypeReference' && node.typeName.type === 'Identifier'
    ? node.typeName.name
    : undefined;
}

/**
 * CHV023: a use case is one operation. Its interface has exactly one method
 * `execute(input: <UseCase>Input)`; if it returns `Result`/`ResultAsync`, the error type is
 * `<UseCase>Error`. Returning no Result at all is reported by CHV042.
 */
export const useCaseShape = createRule({
  name: 'chv023',
  meta: {
    type: 'problem',
    docs: { description: "A use case has exactly one method 'execute' (CHV023)." },
    schema: [],
    messages: { violation: chevronMessage('CHV023', 'use-case-shape') },
  },
  defaultOptions: [],
  create(context) {
    const contract = classifyContractFile(context.filename);
    if (
      resolveModulePath(context.filename) === undefined ||
      contract?.kind !== 'use-case' ||
      contract.role !== 'contract'
    ) {
      return {};
    }
    const base = pascalCase(contract.baseName);
    const inputType = `${base}Input`;
    const errorType = `${base}Error`;

    return {
      TSInterfaceDeclaration(node: TSESTree.TSInterfaceDeclaration): void {
        const name = node.id.name;
        const members = node.body.body;
        const report = (target: TSESTree.Node, finding: string, fix: string): void => {
          context.report({ node: target, messageId: 'violation', data: { finding, fix } });
        };
        const execute = members[0];
        if (
          members.length !== 1 ||
          execute?.type !== 'TSMethodSignature' ||
          memberName(execute) !== 'execute'
        ) {
          const names = members.map((member: TSESTree.TypeElement) => `'${memberName(member)}'`);
          report(
            node.id,
            `Use case '${name}' declares ${names.length === 0 ? 'no members' : `members ${names.join(', ')}`}`,
            "Split into one interface per operation, each with a single 'execute(input)' method",
          );
          return;
        }
        const parameter = execute.params[0];
        const parameterType =
          parameter?.type === 'Identifier' ? parameter.typeAnnotation?.typeAnnotation : undefined;
        if (execute.params.length !== 1 || referenceName(parameterType) !== inputType) {
          report(
            execute,
            `'${name}.execute' must take exactly one parameter of type '${inputType}'`,
            `Declare 'export type ${inputType} = { … }' and use 'execute(input: ${inputType})'`,
          );
        }
        const returnType = execute.returnType?.typeAnnotation;
        const resultName = referenceName(returnType);
        const errorArgument =
          returnType?.type === 'TSTypeReference' ? returnType.typeArguments?.params[1] : undefined;
        // A return type that is no Result at all is CHV042's finding.
        if (
          resultName !== undefined &&
          RESULT_TYPES.has(resultName) &&
          referenceName(errorArgument) !== errorType
        ) {
          report(
            execute.returnType ?? execute,
            `'${name}.execute' must return 'ResultAsync<…, ${errorType}>' or 'Result<…, ${errorType}>'`,
            `Declare 'export type ${errorType} = …' and use it as the error type of the result`,
          );
        }
      },
    };
  },
});
