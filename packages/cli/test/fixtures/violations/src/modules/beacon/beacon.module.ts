import type { createDialingModule } from '../dialing/index.js';
import { InMemoryBeaconStore } from './adapters/in-memory-beacon-store.adapter.js';
import type { PingBeacon } from './use-cases/ping-beacon.use-case.js';
import { PingBeaconImpl } from './use-cases/ping-beacon.use-case.impl.js';

export type BeaconDialing = typeof createDialingModule;

export function createBeaconModule(): PingBeacon {
  return new PingBeaconImpl(new InMemoryBeaconStore(), 3);
}
