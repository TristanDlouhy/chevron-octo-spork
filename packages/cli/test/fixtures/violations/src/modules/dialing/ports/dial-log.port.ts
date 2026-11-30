export type DialLogError = { readonly type: 'DialLogError' };

export interface DialLog {
  append(entry: string): boolean;
}
