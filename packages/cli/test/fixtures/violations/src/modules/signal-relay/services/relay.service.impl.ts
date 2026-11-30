import type { Relay } from './relay.service.js';

export class RelayServiceImpl implements Relay {
  send(signal: string): boolean {
    return signal.length > 0;
  }
}
