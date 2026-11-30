import { ok, type Result } from 'neverthrow';

import type { Beacon } from '../../beacon/domain/beacon.js';
import { createBeaconModule } from '../../beacon/index.js';
import type { StartDial, StartDialError, StartDialInput } from './start-dial.use-case.js';

export class StartDialImpl implements StartDial {
  public execute(input: StartDialInput): Result<boolean, StartDialError> {
    const beacon: Beacon = { id: input.target };
    return ok(createBeaconModule().execute(beacon.id));
  }
}
