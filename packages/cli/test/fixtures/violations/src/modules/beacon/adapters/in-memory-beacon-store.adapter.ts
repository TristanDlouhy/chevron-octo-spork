import type { Beacon } from '../domain/beacon.js';
import type { BeaconStore } from '../ports/beacon-store.port.js';

export class InMemoryBeaconStore implements BeaconStore {
  public load(id: string): Beacon | undefined {
    return id === '' ? undefined : { id };
  }
}
