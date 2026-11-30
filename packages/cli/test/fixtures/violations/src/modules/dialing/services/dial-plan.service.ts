import { DialLogError } from '../ports/dial-log.port.js';

export type DialPlanError = DialLogError;

export interface DialPlanService {
  plan(target: string): boolean;
}
