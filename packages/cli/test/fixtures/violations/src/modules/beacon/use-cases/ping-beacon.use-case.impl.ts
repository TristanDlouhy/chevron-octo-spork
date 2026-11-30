import { InMemoryBeaconStore } from '../adapters/in-memory-beacon-store.adapter.js';
import type { BeaconStore } from '../ports/beacon-store.port.js';
import type { PingBeacon } from './ping-beacon.use-case.js';
import { TrackBeaconImpl } from './track-beacon.use-case.impl.js';

let pings = 0;

export class PingBeaconImpl implements PingBeacon {
  public constructor(
    store: BeaconStore,
    private readonly limit: number,
  ) {
    this.fallback = store;
  }

  private readonly fallback: BeaconStore;

  public execute(id: string): boolean {
    pings += 1;
    const store = new InMemoryBeaconStore();
    return pings < this.limit && store.load(id) !== undefined && new TrackBeaconImpl().execute(id);
  }

  public reset(): void {
    pings = this.fallback.load('') === undefined ? 0 : pings;
  }
}
