import { LapTracker, type CompletedLap } from './lapTracker';
import { fingerprint, flattenSetup, hasSettings } from './setupFingerprint';
import {
  TrackSurface,
  isDryTrack,
  isWetTyre,
  type ComboFile,
  type CurrentSetup,
  type Lap,
  type SessionSnapshot,
  type SetupRecord,
  type Stint,
  type TelemetryTick,
} from './types';

export interface TrackerDeps {
  /** Return the stored combo for this key, or null if none exists yet. */
  loadCombo(key: string): ComboFile | null;
  saveCombo(combo: ComboFile): void;
  /** Called whenever anything the UI shows has changed. */
  onChange(): void;
  now?: () => Date;
}

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function comboKey(s: Pick<SessionSnapshot, 'carName' | 'trackName' | 'trackConfig'>): string {
  return `${slug(s.carName)}__${slug(`${s.trackName} ${s.trackConfig}`)}`;
}

/** A, B, … Z, AA, AB, … */
export function setupLabel(index: number): string {
  let label = '';
  for (let n = index; n >= 0; n = Math.floor(n / 26) - 1) {
    label = String.fromCharCode(65 + (n % 26)) + label;
  }
  return label;
}

/**
 * Follows a session: which setup is on the car, which tyre stint is running,
 * and which laps were driven on them. Nothing is written until a lap completes.
 */
export class SessionTracker {
  combo: ComboFile | null = null;
  current: CurrentSetup | null = null;
  lastLap: { setupId: string; stintId: string; lap: Lap } | null = null;

  private snapshot: SessionSnapshot | null = null;
  private prev: TelemetryTick | null = null;
  private laps: LapTracker | null = null;
  private stint: Stint | null = null;
  private stintCounter = 0;
  private readonly now: () => Date;

  constructor(private readonly deps: TrackerDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  onSession(snapshot: SessionSnapshot): void {
    this.snapshot = snapshot;
    const key = comboKey(snapshot);
    if (this.combo?.key !== key) {
      this.combo = this.deps.loadCombo(key) ?? {
        version: 1,
        key,
        carId: snapshot.carId,
        carName: snapshot.carName,
        trackId: snapshot.trackId,
        trackName: snapshot.trackName,
        trackConfig: snapshot.trackConfig,
        setups: [],
      };
      this.current = null;
      this.lastLap = null;
      this.endStint();
    }

    const params = flattenSetup(snapshot.carSetup);
    if (!hasSettings(params)) return;
    const id = fingerprint(params);
    if (this.current?.id !== id) {
      // A different car state: whatever was running is over.
      this.endStint();
      this.current = {
        id,
        fileName: snapshot.setupFileName,
        params,
        pending: !this.combo.setups.some((s) => s.id === id),
        stintId: null,
        compound: this.prev?.tireCompound ?? 0,
        compoundName: this.compoundName(this.prev?.tireCompound ?? 0),
        trackWetness: this.prev?.trackWetness ?? 0,
      };
    } else {
      this.current.fileName = snapshot.setupFileName;
    }
    this.deps.onChange();
  }

  onTick(tick: TelemetryTick): void {
    const prev = this.prev;
    this.prev = tick;
    if (!this.current || !this.combo) return;

    // The UI only needs to know when the track stops or starts being dry, and which level it is at.
    if (tick.trackWetness !== this.current.trackWetness) {
      this.current.trackWetness = tick.trackWetness;
      this.deps.onChange();
    }

    if (!tick.isOnTrack) {
      if (this.stint) {
        this.endStint();
        this.deps.onChange();
      }
      return;
    }

    const newStint =
      !this.stint ||
      !prev ||
      !prev.isOnTrack ||
      tick.sessionNum !== prev.sessionNum ||
      tick.tireCompound !== prev.tireCompound ||
      tick.tireSetsUsed > prev.tireSetsUsed;
    if (newStint) this.startStint(tick);

    const completed = this.laps!.update(tick);
    if (completed) this.recordLap(completed);

    if (tick.trackSurface === TrackSurface.InPitStall && tick.tyreTemps && this.stint!.laps.length > 0) {
      this.capturePitTemps(tick);
    }
  }

  onDisconnect(): void {
    this.endStint();
    this.prev = null;
    this.deps.onChange();
  }

  private compoundName(compound: number): string {
    return this.snapshot?.compoundNames[compound] ?? '';
  }

  private startStint(tick: TelemetryTick): void {
    this.stint = {
      id: `${this.now().getTime().toString(36)}-${this.stintCounter++}`,
      startedAt: this.now().toISOString(),
      sessionType: this.snapshot?.sessionTypes[tick.sessionNum] ?? '',
      compound: tick.tireCompound,
      compoundName: this.compoundName(tick.tireCompound),
      laps: [],
    };
    this.laps = new LapTracker();
    this.current!.stintId = this.stint.id;
    this.current!.compound = this.stint.compound;
    this.current!.compoundName = this.stint.compoundName;
    this.deps.onChange();
  }

  private endStint(): void {
    this.stint = null;
    this.laps = null;
    if (this.current) this.current.stintId = null;
  }

  /** First completed lap on a setup creates its record; first lap of a stint attaches the stint. */
  private recordLap(completed: CompletedLap): void {
    // Only laps on a fully dry track and dry tyres are comparable; anything else is not recorded at all.
    if (!isDryTrack(completed.trackWetness) || isWetTyre(this.stint!.compoundName)) return;

    const combo = this.combo!;
    const current = this.current!;
    const stint = this.stint!;

    let setup = combo.setups.find((s) => s.id === current.id);
    if (!setup) {
      setup = {
        id: current.id,
        label: setupLabel(combo.setups.length),
        fileName: current.fileName,
        createdAt: this.now().toISOString(),
        params: current.params,
        stints: [],
      } satisfies SetupRecord;
      combo.setups.push(setup);
      current.pending = false;
    }
    if (!setup.stints.includes(stint)) setup.stints.push(stint);

    const start = completed.startTick;
    const lap: Lap = {
      lapNumber: completed.lapNumber,
      time: completed.time,
      flags: completed.flags,
      fuel: Number(start.fuelLevel.toFixed(2)),
      trackTemp: Number(start.trackTemp.toFixed(1)),
      airTemp: Number(start.airTemp.toFixed(1)),
      trackWetness: completed.trackWetness,
      at: this.now().toISOString(),
    };
    stint.laps.push(lap);
    this.lastLap = { setupId: setup.id, stintId: stint.id, lap };
    this.deps.saveCombo(combo);
    this.deps.onChange();
  }

  private capturePitTemps(tick: TelemetryTick): void {
    const stint = this.stint!;
    const temps = tick.tyreTemps!;
    const round = (a: number[]): number[] => a.map((t) => Number(t.toFixed(1)));
    const next = { LF: round(temps.LF), RF: round(temps.RF), LR: round(temps.LR), RR: round(temps.RR) };
    if (JSON.stringify(next) === JSON.stringify(stint.pitTyreTemps)) return;
    stint.pitTyreTemps = next;
    this.deps.saveCombo(this.combo!);
  }
}
