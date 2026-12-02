import type { SessionSnapshot, TelemetryTick } from '../../core/types';

export interface TelemetryHandlers {
  onConnect(): void;
  onSession(snapshot: SessionSnapshot): void;
  onTick(tick: TelemetryTick): void;
  onDisconnect(): void;
}

export interface TelemetrySource {
  start(handlers: TelemetryHandlers): void;
  stop(): void;
}
