import path from 'node:path';

import { chevronMessage, createRule } from './create-rule.js';
import { checkFileName, resolveModulePath } from './module-path.js';

/**
 * CHV011: kebab-case file names with the fixed suffix of their layer, derived from the path alone.
 * `index.ts` below the module root is left to CHV014, nested directories to CHV010.
 */
export const fileNaming = createRule({
  name: 'chv011',
  meta: {
    type: 'problem',
    docs: { description: 'kebab-case file names with a fixed suffix per layer (CHV011).' },
    schema: [],
    messages: { violation: chevronMessage('CHV011', 'file-naming') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    if (modulePath === undefined || path.basename(context.filename) === 'index.ts') {
      return {};
    }
    const result = checkFileName(modulePath);
    if (result.ok) {
      return {};
    }
    const relative = modulePath.segments.join('/');
    return {
      Program(program): void {
        context.report({
          node: program,
          loc: { line: 1, column: 0 },
          messageId: 'violation',
          data: {
            finding: `'${relative}' does not match ${result.hint}`,
            fix: `Rename the file to ${result.hint}, using kebab-case`,
          },
        });
      },
    };
  },
});
