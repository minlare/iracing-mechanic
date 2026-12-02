import type { SessionSnapshot, TelemetryTick } from '../../core/types';
import type { TelemetryHandlers, TelemetrySource } from './source';

type Sdk = import('irsdk-node').IRacingSDK;
type Telemetry = ReturnType<Sdk['getTelemetry']>;

const POLL_MS = 50;
const RECONNECT_MS = 2000;
const STALE_MS = 3000;

function first<T>(v: { value: T[] } | undefined, fallback: T): T {
  return v && v.value.length > 0 ? v.value[0] : fallback;
}

function toTick(t: Telemetry): TelemetryTick {
  const any = t as unknown as Record<string, { value: number[] | boolean[] } | undefined>;
  const num = (name: string, fallback = 0): number => first(any[name] as { value: number[] } | undefined, fallback);
  const bool = (name: string): boolean => Boolean(first(any[name] as { value: boolean[] } | undefined, false));
  const temps = (c: string): number[] => [num(`${c}tempCL`), num(`${c}tempCM`), num(`${c}tempCR`)];
  return {
    sessionTime: num('SessionTime'),
    sessionNum: num('SessionNum'),
    lapCompleted: num('LapCompleted'),
    lapLastLapTime: num('LapLastLapTime', -1),
    isOnTrack: bool('IsOnTrack'),
    onPitRoad: bool('OnPitRoad'),
    trackSurface: num('PlayerTrackSurface', -1),
    incidentCount: num('PlayerCarMyIncidentCount'),
    towTime: num('PlayerCarTowTime'),
    tireCompound: num('PlayerTireCompound'),
    tireSetsUsed:
      num('TireSetsUsed') + num('LFTiresUsed') + num('RFTiresUsed') + num('LRTiresUsed') + num('RRTiresUsed'),
    fuelLevel: num('FuelLevel'),
    trackTemp: num('TrackTempCrew'),
    airTemp: num('AirTemp'),
    trackWetness: num('TrackWetness'),
    tyreTemps: any.LFtempCM ? { LF: temps('LF'), RF: temps('RF'), LR: temps('LR'), RR: temps('RR') } : undefined,
  };
}

function toSnapshot(sdk: Sdk): SessionSnapshot | null {
  const data = sdk.getSessionData();
  if (!data) return null;
  const weekend = data.WeekendInfo;
  const drivers = data.DriverInfo;
  if (!weekend || !drivers) return null;
  const me = drivers.Drivers?.find((d) => d.CarIdx === drivers.DriverCarIdx);

  const sessionTypes: Record<number, string> = {};
  for (const s of data.SessionInfo?.Sessions ?? []) sessionTypes[s.SessionNum] = s.SessionType;

  // Not in the SDK's type definitions, but present for cars with more than one compound.
  const tyres = (drivers as unknown as { DriverTires?: { TireIndex: number; TireCompoundType: string }[] })
    .DriverTires;
  const compoundNames: Record<number, string> = {};
  for (const t of tyres ?? []) compoundNames[t.TireIndex] = String(t.TireCompoundType).replace(/"/g, '');

  return {
    carId: me?.CarID ?? 0,
    carName: me?.CarScreenName ?? 'Unknown car',
    trackId: weekend.TrackID,
    trackName: weekend.TrackDisplayName,
    trackConfig: weekend.TrackConfigName ?? '',
    sessionTypes,
    setupFileName: drivers.DriverSetupName ?? '',
    compoundNames,
    carSetup: data.CarSetup ?? {},
  };
}

/** Reads live data from the iRacing shared memory via irsdk-node. Windows only. */
export class IracingSource implements TelemetrySource {
  private timer: NodeJS.Timeout | null = null;
  private sdk: Sdk | null = null;
  private stopped = false;

  constructor(private readonly onTyreLog?: (tick: TelemetryTick) => void) {}

  start(handlers: TelemetryHandlers): void {
    this.stopped = false;
    void this.waitForSim(handlers);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.sdk?.stopSDK();
    this.sdk = null;
  }

  private async waitForSim(handlers: TelemetryHandlers): Promise<void> {
    if (this.stopped) return;
    try {
      const { IRacingSDK } = await import('irsdk-node');
      if (await IRacingSDK.IsSimRunning()) {
        const sdk = new IRacingSDK({ autoEnableTelemetry: true });
        if (sdk.startSDK()) {
          this.sdk = sdk;
          handlers.onConnect();
          this.poll(handlers, -1, Date.now());
          return;
        }
      }
    } catch (err) {
      console.error('iRacing SDK unavailable:', err);
    }
    this.timer = setTimeout(() => void this.waitForSim(handlers), RECONNECT_MS);
  }

  private poll(handlers: TelemetryHandlers, sessionVersion: number, lastData: number): void {
    const sdk = this.sdk;
    if (!sdk || this.stopped) return;
    let version = sessionVersion;
    let seen = lastData;
    try {
      if (sdk.waitForData(10)) {
        seen = Date.now();
        const v = sdk.getSessionVersionNum();
        if (v !== version) {
          const snapshot = toSnapshot(sdk);
          if (snapshot) {
            version = v;
            handlers.onSession(snapshot);
          }
        }
        const tick = toTick(sdk.getTelemetry());
        handlers.onTick(tick);
        this.onTyreLog?.(tick);
      }
    } catch (err) {
      console.error('Telemetry read failed:', err);
    }

    if (Date.now() - seen > STALE_MS) {
      sdk.stopSDK();
      this.sdk = null;
      handlers.onDisconnect();
      this.timer = setTimeout(() => void this.waitForSim(handlers), RECONNECT_MS);
      return;
    }
    this.timer = setTimeout(() => this.poll(handlers, version, seen), POLL_MS);
  }
}
