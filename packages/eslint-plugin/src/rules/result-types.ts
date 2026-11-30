import { ESLintUtils, type TSESLint, type TSESTree } from '@typescript-eslint/utils';
import ts from 'typescript';

import { classifyContractFile, fileRole, resolveModulePath } from './module-path.js';

/** Accepted Result type names (RULES.md CHV04x, configurable later). */
export const RESULT_TYPE_NAMES: ReadonlySet<string> = new Set(['Result', 'ResultAsync']);

const RESULT_PARTS: ReadonlySet<string> = new Set(['ResultAsync', 'Ok', 'Err']);

function isTypeReference(type: ts.Type): type is ts.TypeReference {
  return (
    'objectFlags' in type &&
    typeof type.objectFlags === 'number' &&
    (type.objectFlags & ts.ObjectFlags.Reference) !== 0
  );
}

function symbolName(type: ts.Type): string | undefined {
  return type.getSymbol()?.getName();
}

/** True for Result, ResultAsync, an alias of them, or Promise<Result>. */
export function isResultType(checker: ts.TypeChecker, type: ts.Type): boolean {
  if (type.aliasSymbol !== undefined && RESULT_TYPE_NAMES.has(type.aliasSymbol.getName())) {
    return true;
  }
  if (type.isUnion()) {
    return type.types.every((member: ts.Type) => RESULT_PARTS.has(symbolName(member) ?? ''));
  }
  const name = symbolName(type);
  if (name === 'ResultAsync') {
    return true;
  }
  if (name === 'Promise' && isTypeReference(type)) {
    const inner = checker.getTypeArguments(type)[0];
    return inner !== undefined && isResultType(checker, inner);
  }
  return false;
}

/** The error type E of a Result-like type, if it can be read. */
export function errorTypeOf(checker: ts.TypeChecker, type: ts.Type): ts.Type | undefined {
  if (type.aliasSymbol !== undefined && RESULT_TYPE_NAMES.has(type.aliasSymbol.getName())) {
    return type.aliasTypeArguments?.[1];
  }
  if (type.isUnion()) {
    const first = type.types[0];
    return first === undefined ? undefined : errorTypeOf(checker, first);
  }
  if (!isTypeReference(type)) {
    return undefined;
  }
  const name = symbolName(type);
  const typeArguments = checker.getTypeArguments(type);
  if (name === 'Promise') {
    const inner = typeArguments[0];
    return inner === undefined ? undefined : errorTypeOf(checker, inner);
  }
  return RESULT_PARTS.has(name ?? '') ? typeArguments[1] : undefined;
}

export type CheckedSignature = {
  /** e.g. 'GateRepository.findByAddress' or 'createGate'. */
  readonly label: string;
  /** Name of the owning contract interface, undefined for domain functions. */
  readonly contract: string | undefined;
  readonly node: TSESTree.Node;
  readonly returnType: ts.Type;
};

/**
 * Collects the signatures that CHV042/CHV043 look at: every method of an interface in a contract
 * file, and (with `includeDomain`) every exported function in `domain/`.
 */
export function collectSignatures(
  context: Readonly<TSESLint.RuleContext<string, readonly unknown[]>>,
  includeDomain: boolean,
  onSignature: (signature: CheckedSignature) => void,
): TSESLint.RuleListener {
  const modulePath = resolveModulePath(context.filename);
  const role = modulePath === undefined ? undefined : fileRole(modulePath);
  const fileName = modulePath?.segments[modulePath.segments.length - 1] ?? '';
  const isContract = role === 'ports' || classifyContractFile(fileName)?.role === 'contract';
  const isDomain = includeDomain && role === 'domain';
  if (!isContract && !isDomain) {
    return {};
  }
  const services = ESLintUtils.getParserServices(context);
  const checker = services.program.getTypeChecker();

  const fromDeclaration = (
    node: TSESTree.Node,
    declaration: ts.SignatureDeclaration,
  ): ts.Type | undefined => {
    const signature = checker.getSignatureFromDeclaration(declaration);
    return signature === undefined ? undefined : checker.getReturnTypeOfSignature(signature);
  };

  return {
    TSInterfaceDeclaration(node: TSESTree.TSInterfaceDeclaration): void {
      if (!isContract) {
        return;
      }
      for (const member of node.body.body) {
        if (member.type !== 'TSMethodSignature' && member.type !== 'TSPropertySignature') {
          continue;
        }
        const tsMember = services.esTreeNodeToTSNodeMap.get(member);
        const memberName = member.key.type === 'Identifier' ? member.key.name : '<member>';
        let returnType: ts.Type | undefined;
        if (ts.isMethodSignature(tsMember)) {
          returnType = fromDeclaration(member, tsMember);
        } else if (
          ts.isPropertySignature(tsMember) &&
          tsMember.type !== undefined &&
          ts.isFunctionTypeNode(tsMember.type)
        ) {
          returnType = fromDeclaration(member, tsMember.type);
        }
        if (returnType !== undefined) {
          onSignature({
            label: `${node.id.name}.${memberName}`,
            contract: node.id.name,
            node: member,
            returnType,
          });
        }
      }
    },
    'Program > ExportNamedDeclaration > FunctionDeclaration'(
      node: TSESTree.FunctionDeclaration,
    ): void {
      if (!isDomain || node.id === null) {
        return;
      }
      const returnType = fromDeclaration(node, services.esTreeNodeToTSNodeMap.get(node));
      if (returnType !== undefined) {
        onSignature({ label: node.id.name, contract: undefined, node: node.id, returnType });
      }
    },
  };
}
