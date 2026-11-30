import { errAsync, okAsync, ResultAsync } from 'neverthrow';

import { charge } from '../domain/cell.js';
import type { CellStore } from '../ports/cell-store.port.js';
import type { ChargeCell, ChargeCellError, ChargeCellInput } from './charge-cell.use-case.js';

export class ChargeCellImpl implements ChargeCell {
  public constructor(private readonly store: CellStore) {}

  public execute(input: ChargeCellInput): ResultAsync<number, ChargeCellError> {
    try {
      const level = charge(input.id.length);
      const pending = Promise.resolve(level).catch(() => 0);
      return ResultAsync.fromSafePromise(pending).andThen((value: number) =>
        value > 0 ? okAsync(value) : errAsync({ type: 'CellStoreError', cause: this.store }),
      );
    } catch (cause: unknown) {
      return errAsync({ type: 'CellStoreError', cause });
    }
  }
}
