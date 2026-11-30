import { ESLintUtils } from '@typescript-eslint/utils';

import { chevronMessage, createRule } from './create-rule.js';
import { collectSignatures, isResultType, type CheckedSignature } from './result-types.js';

/**
 * CHV042: every method of a contract (port, service, use case) returns a Result type. Whether a
 * domain function can fail is not decidable from its code, so the domain part stays a review rule.
 */
export const resultReturn = createRule({
  name: 'chv042',
  meta: {
    type: 'problem',
    docs: { description: 'Contract methods return a Result (CHV042).' },
    schema: [],
    messages: { violation: chevronMessage('CHV042', 'result-return') },
  },
  defaultOptions: [],
  create(context) {
    const listener = collectSignatures(context, false, (signature: CheckedSignature): void => {
      const checker = ESLintUtils.getParserServices(context).program.getTypeChecker();
      if (isResultType(checker, signature.returnType)) {
        return;
      }
      const errorName = `${(signature.contract ?? '').replace(/Service$/, '')}Error`;
      context.report({
        node: signature.node,
        messageId: 'violation',
        data: {
          finding: `'${signature.label}' returns '${checker.typeToString(signature.returnType)}'`,
          fix: `Return 'ResultAsync<…, ${errorName}>' or 'Result<…, ${errorName}>' and declare the error type`,
        },
      });
    });
    return listener;
  },
});
