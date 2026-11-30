import type { DialLog } from '../ports/dial-log.port.js';
import type { DialTone } from './dial-tone.js';

export type Dial = { readonly target: string; readonly log: DialLog; readonly tone?: DialTone };

export function dialedAt(): number {
  return Date.now();
}
