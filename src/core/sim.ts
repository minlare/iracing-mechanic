import { TrackSurface, type SessionSnapshot, type TelemetryTick } from './types';

/** Scripted iRacing session, used by the unit tests and the mock telemetry source. */
export type SimEvent = { session: SessionSnapshot } | { tick: TelemetryTick };

export interface SimLap {
  time: number;
  offTrack?: boolean;
  incident?: boolean;
  /** iRacing never publishes a lap time (e.g. an invalidated lap). */
  noTime?: boolean;
  /** The lap time is published a few samples after the line is crossed. */
  lateTime?: boolean;
}

export interface MockSetupOptions {
  frontPressure?: number;
  rearPressure?: number;
  frontCamber?: number;
  rearArb?: string;
  fuel?: number;
  /** Post-run tyre readouts, which must not affect setup identity. */
  hotPressure?: number;
  tread?: number;
  updateCount?: number;
}

/** A CarSetup tree shaped like the one iRacing sends for a simple road car. */
export function mockSetup(o: MockSetupOptions = {}): unknown {
  const tyre = (cold: number) => ({
    ColdPressure: `${cold} kPa`,
    LastHotPressure: `${o.hotPressure ?? cold} kPa`,
    LastTempsOMI: '38C, 38C, 38C',
    TreadRemaining: `${o.tread ?? 100}%, ${o.tread ?? 100}%, ${o.tread ?? 100}%`,
  });
  const corner = (camber: number) => ({
    CornerWeight: `${2900 + Math.round((o.fuel ?? 20) * 4)} N`,
    RideHeight: '127 mm',
    SpringPerchOffset: '60 mm',
    Camber: `${camber.toFixed(1)} deg`,
  });
  const fp = o.frontPressure ?? 207;
  const rp = o.rearPressure ?? 207;
  return {
    UpdateCount: o.updateCount ?? 1,
    Tires: { LeftFront: tyre(fp), RightFront: tyre(fp), LeftRear: tyre(rp), RightRear: tyre(rp) },
    Chassis: {
      Front: { ToeIn: '-1.6 mm', CrossWeight: '50.0%', AntiRollBar: 'Firm' },
      LeftFront: corner(o.frontCamber ?? -2.7),
      RightFront: corner(o.frontCamber ?? -2.7),
      LeftRear: corner(-2.1),
      RightRear: corner(-2.1),
      Rear: { FuelLevel: `${(o.fuel ?? 20).toFixed(1)} L`, ToeIn: '+1.6 mm', AntiRollBar: o.rearArb ?? 'Unhooked' },
    },
  };
}

export function mockSession(setup: MockSetupOptions = {}): SessionSnapshot {
  return {
    carId: 67,
    carName: 'Mazda MX-5 Cup',
    trackId: 47,
    trackName: 'Lime Rock Park',
    trackConfig: 'Full Course',
    sessionTypes: { 0: 'Practice' },
    setupFileName: 'baseline.sto',
    compoundNames: { 0: 'Hard', 1: 'Soft', 2: 'Wet' },
    carSetup: mockSetup(setup),
  };
}

export class Sim {
  readonly events: SimEvent[] = [];
  private t = 0;
  private state: TelemetryTick = {
    sessionTime: 0,
    sessionNum: 0,
    lapCompleted: 0,
    lapLastLapTime: -1,
    isOnTrack: false,
    onPitRoad: true,
    trackSurface: TrackSurface.NotInWorld,
    incidentCount: 0,
    towTime: 0,
    tireCompound: 0,
    tireSetsUsed: 0,
    fuelLevel: 20,
    trackTemp: 31,
    airTemp: 24,
    trackWetness: 1,
  };

  constructor(private readonly hz = 10) {}

  session(snapshot: SessionSnapshot): this {
    this.events.push({ session: snapshot });
    return this;
  }

  private emit(patch: Partial<TelemetryTick> = {}, seconds = 1 / this.hz): void {
    this.t += seconds;
    this.state = { ...this.state, ...patch, sessionTime: Number(this.t.toFixed(4)) };
    this.events.push({ tick: this.state });
  }

  private run(seconds: number, patch: Partial<TelemetryTick> = {}): void {
    this.emit(patch);
    const steps = Math.max(0, Math.round(seconds * this.hz) - 1);
    for (let i = 0; i < steps; i++) this.emit({ fuelLevel: this.state.fuelLevel - 0.0003 });
  }

  /** Sit in the garage, out of the car. */
  garage(seconds = 2): this {
    this.run(seconds, { isOnTrack: false, onPitRoad: true, trackSurface: TrackSurface.NotInWorld });
    return this;
  }

  /** Get in the car in the pit stall. */
  enterCar(fuel = 20): this {
    this.run(1, { isOnTrack: true, onPitRoad: true, trackSurface: TrackSurface.InPitStall, fuelLevel: fuel });
    return this;
  }

  private crossLine(time: number, noTime?: boolean, lateTime?: boolean): void {
    const lapCompleted = this.state.lapCompleted + 1;
    if (noTime) {
      this.emit({ lapCompleted });
    } else if (lateTime) {
      this.emit({ lapCompleted });
      this.emit();
      this.emit({ lapLastLapTime: time });
    } else {
      this.emit({ lapCompleted, lapLastLapTime: time });
    }
  }

  outLap(time = 95): this {
    this.run(5, { onPitRoad: true, trackSurface: TrackSurface.InPitStall });
    this.run(time - 5, { onPitRoad: false, trackSurface: TrackSurface.OnTrack });
    this.crossLine(time);
    return this;
  }

  lap(lap: SimLap | number): this {
    const l = typeof lap === 'number' ? { time: lap } : lap;
    const third = l.time / 3;
    this.run(third, { onPitRoad: false, trackSurface: TrackSurface.OnTrack });
    if (l.offTrack) {
      this.run(1, { trackSurface: TrackSurface.OffTrack });
      this.run(third - 1, { trackSurface: TrackSurface.OnTrack });
    } else if (l.incident) {
      this.run(third, { incidentCount: this.state.incidentCount + 1 });
    } else {
      this.run(third);
    }
    this.run(third - 1 / this.hz);
    this.crossLine(l.time, l.noTime, l.lateTime);
    return this;
  }

  laps(...times: number[]): this {
    for (const t of times) this.lap(t);
    return this;
  }

  /** Drive into the pit stall mid-lap and stop. */
  pitIn(tyreTemp = 82): this {
    this.run(20);
    this.run(5, { onPitRoad: true, trackSurface: TrackSurface.ApproachingPits });
    const temps = [tyreTemp + 3, tyreTemp, tyreTemp - 2];
    this.run(2, {
      trackSurface: TrackSurface.InPitStall,
      tyreTemps: { LF: temps, RF: temps, LR: temps, RR: temps },
    });
    return this;
  }

  /** Change tyres during a pit stop without leaving the car. */
  changeTyres(compound = this.state.tireCompound): this {
    this.run(3, { tireSetsUsed: this.state.tireSetsUsed + 1, tireCompound: compound });
    return this;
  }

  /** Change the track wetness (iRacing scale: 1 dry … 7 extremely wet). */
  wetness(level: number): this {
    this.emit({ trackWetness: level });
    return this;
  }

  /** Let time pass after the last event (e.g. for a pending lap time to time out). */
  idle(seconds: number): this {
    this.run(seconds);
    return this;
  }
}
