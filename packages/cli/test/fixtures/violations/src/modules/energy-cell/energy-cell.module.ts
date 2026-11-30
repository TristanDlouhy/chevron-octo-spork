import { MemoryCellStore } from './adapters/memory-cell-store.adapter.js';
import type { ChargeCell } from './use-cases/charge-cell.use-case.js';
import { ChargeCellImpl } from './use-cases/charge-cell.use-case.impl.js';

export function createEnergyCellModule(): ChargeCell {
  return new ChargeCellImpl(new MemoryCellStore());
}
