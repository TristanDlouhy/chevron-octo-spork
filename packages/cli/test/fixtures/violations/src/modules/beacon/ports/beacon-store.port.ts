import type { Beacon } from '../domain/beacon.js';

export interface BeaconStore {
  load(id: string): Beacon | undefined;
}
