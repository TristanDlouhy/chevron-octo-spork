import type { ResultAsync } from 'neverthrow';

export type CellStoreError = { readonly type: 'CellStoreError'; readonly cause: unknown };

export interface CellStore {
  load(id: string): ResultAsync<number, string>;
  save(id: string, level: number): ResultAsync<number, CellStoreError | Error>;
}
