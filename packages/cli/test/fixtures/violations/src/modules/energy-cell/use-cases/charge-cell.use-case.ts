import type { ResultAsync } from 'neverthrow';

import type { CellStoreError } from '../ports/cell-store.port.js';

export type ChargeCellInput = { readonly id: string };

export type ChargeCellError = CellStoreError;

export interface ChargeCell {
  execute(input: ChargeCellInput): ResultAsync<number, ChargeCellError>;
}
