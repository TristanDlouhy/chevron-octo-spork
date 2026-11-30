import type { TrackBeacon } from './track-beacon.use-case.js';

export class TrackBeaconImpl implements TrackBeacon {
  public execute(id: string): boolean {
    return id.length > 0;
  }
}
