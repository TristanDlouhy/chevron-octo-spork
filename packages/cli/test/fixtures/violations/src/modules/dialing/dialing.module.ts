import type { StartDial } from './use-cases/start-dial.use-case.js';
import { StartDialImpl } from './use-cases/start-dial.use-case.impl.js';

export function createDialingModule(): StartDial {
  return new StartDialImpl();
}
