import { errAsync, okAsync, type ResultAsync } from 'neverthrow';

import type { CellStore, CellStoreError } from '../ports/cell-store.port.js';

export class MemoryCellStore implements CellStore {
  private readonly levels = new Map<string, number>();

  public load(id: string): ResultAsync<number, string> {
    const level = this.levels.get(id);
    return level === undefined ? errAsync(id) : okAsync(level);
  }

  public save(id: string, level: number): ResultAsync<number, CellStoreError> {
    try {
      this.levels.set(id, level);
      return okAsync(level);
    } catch (cause: unknown) {
      return errAsync({ type: 'CellStoreError', cause });
    }
  }
}
