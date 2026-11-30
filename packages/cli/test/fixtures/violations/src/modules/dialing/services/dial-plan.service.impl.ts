import { readFileSync } from 'node:fs';

import type { StartDial } from '../use-cases/start-dial.use-case.js';
import type { DialPlanService } from './dial-plan.service.js';

export class DialPlanServiceImpl implements DialPlanService {
  public plan(target: string): boolean {
    const sinks: readonly unknown[] = [console, readFileSync];
    const starter: StartDial | undefined = undefined;
    return starter === undefined && sinks.length > target.length;
  }
}
