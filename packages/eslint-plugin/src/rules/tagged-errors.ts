import { ESLintUtils } from '@typescript-eslint/utils';
import ts from 'typescript';

import { chevronMessage, createRule } from './create-rule.js';
import {
  collectSignatures,
  errorTypeOf,
  isResultType,
  type CheckedSignature,
} from './result-types.js';

const FIX_TAG = "Use a type like { readonly type: 'GateNotFound'; … } or a union of such types";

type TagProblem = { readonly finding: string; readonly fix: string };

function tagProblem(
  checker: ts.TypeChecker,
  member: ts.Type,
  label: string,
): TagProblem | undefined {
  const text = checker.typeToString(member);
  const declaration = member.getSymbol()?.declarations?.[0];
  const isClass = declaration !== undefined && ts.isClassDeclaration(declaration);
  const tag = member.getProperty('type');
  const tagType = tag === undefined ? undefined : checker.getTypeOfSymbol(tag);
  if (
    (member.flags & ts.TypeFlags.Object) === 0 ||
    isClass ||
    tagType === undefined ||
    !tagType.isStringLiteral()
  ) {
    return { finding: `Error type '${text}' in '${label}' is not a tagged object`, fix: FIX_TAG };
  }
  const name = member.aliasSymbol?.getName();
  if (name !== undefined && tagType.value !== name) {
    return {
      finding: `Error type '${name}' in '${label}' has tag '${tagType.value}'`,
      fix: `Set the field to "type: '${name}'"; the tag equals the type name`,
    };
  }
  return undefined;
}

/**
 * CHV043: the error type of a Result is a tagged object or a union of them; the tag equals the
 * type name. Checked on contract methods and exported domain functions that return a Result.
 */
export const taggedErrors = createRule({
  name: 'chv043',
  meta: {
    type: 'problem',
    docs: { description: "Error types are objects with a literal 'type' field (CHV043)." },
    schema: [],
    messages: { violation: chevronMessage('CHV043', 'tagged-errors') },
  },
  defaultOptions: [],
  create(context) {
    return collectSignatures(context, true, (signature: CheckedSignature): void => {
      const checker = ESLintUtils.getParserServices(context).program.getTypeChecker();
      if (!isResultType(checker, signature.returnType)) {
        return;
      }
      const errorType = errorTypeOf(checker, signature.returnType);
      if (errorType === undefined || (errorType.flags & ts.TypeFlags.Never) !== 0) {
        return;
      }
      const members = errorType.isUnion() ? errorType.types : [errorType];
      for (const member of members) {
        const problem = tagProblem(checker, member, signature.label);
        if (problem !== undefined) {
          context.report({ node: signature.node, messageId: 'violation', data: problem });
          return;
        }
      }
    });
  },
});
