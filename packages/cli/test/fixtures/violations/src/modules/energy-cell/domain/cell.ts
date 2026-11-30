import { err, ok, type Result } from 'neverthrow';

export type CellEmpty = { readonly type: 'Empty' };

export function charge(level: number): number {
  if (level < 0) {
    throw new RangeError('negative level');
  }
  return level;
}

export async function warmUp(level: number): Promise<number> {
  return level > 0 ? level : Promise.reject(new RangeError('cold'));
}

export function drain(level: number): Result<number, CellEmpty> {
  return level > 0 ? ok(level - 1) : err({ type: 'Empty' });
}
