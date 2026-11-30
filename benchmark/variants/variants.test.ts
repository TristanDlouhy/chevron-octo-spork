// The variants differ only by what they add: D adds the skill to A, C adds the checker to D.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const variants = import.meta.dirname;
const read = (path: string): string => readFileSync(join(variants, path), 'utf8');

describe('variants', () => {
  test('D extends the prompt of A', () => {
    expect(read('D/prompt.md').startsWith(read('A/prompt.md').trimEnd())).toBe(true);
  });

  test('C extends the prompt of D', () => {
    expect(read('C/prompt.md').startsWith(read('D/prompt.md').trimEnd())).toBe(true);
  });

  test('C and D ship the same skill file', () => {
    expect(read('C/extra/CHEVRON.md')).toBe(read('D/extra/CHEVRON.md'));
  });
});
