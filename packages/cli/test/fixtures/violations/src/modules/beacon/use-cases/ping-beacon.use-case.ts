export interface PingBeacon {
  execute(id: string): boolean;
  reset(): void;
}
