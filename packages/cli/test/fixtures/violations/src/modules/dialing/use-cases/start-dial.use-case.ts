import type { Result } from 'neverthrow';

export type StartDialInput = { readonly target: string };

export type StartDialError = { readonly type: 'StartDialFailed' };

export interface StartDial {
  execute(input: StartDialInput): Result<boolean, StartDialError>;
}
