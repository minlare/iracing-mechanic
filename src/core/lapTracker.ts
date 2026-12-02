import { TrackSurface, type LapFlag, type TelemetryTick } from './types';

export interface CompletedLap {
  lapNumber: number;
  time: number;
  flags: LapFlag[];
  /** Wettest the track was at any point in the lap (iRacing scale). */
  trackWetness: number;
  /** Tick taken at the start of the lap, for fuel and conditions. */
  startTick: TelemetryTick;
}

/** How long to wait for iRacing to publish the official lap time after the line is crossed. */
const LAP_TIME_WAIT_S = 3;

/**
 * Turns a stream of telemetry ticks into completed laps for one stint.
 * A new tracker is created whenever a stint starts, so the lap in progress at
 * that moment is always flagged as the stint's first (out) lap.
 */
export class LapTracker {
  private prev: TelemetryTick | null = null;
  private lapStart: TelemetryTick | null = null;
  private flags = new Set<LapFlag>(['first-lap']);
  private wetness = 0;
  private awaiting: {
    lapNumber: number;
    flags: LapFlag[];
    trackWetness: number;
    startTick: TelemetryTick;
    previousTime: number;
    crossedAt: number;
  } | null = null;

  /** Feed one tick. Returns a lap when one has just been finalised. */
  update(tick: TelemetryTick): CompletedLap | null {
    const prev = this.prev;
    this.prev = tick;
    if (!prev) {
      this.lapStart = tick;
      this.observe(tick, tick);
      return null;
    }

    let completed: CompletedLap | null = null;

    if (this.awaiting) {
      const w = this.awaiting;
      if (tick.lapLastLapTime > 0 && tick.lapLastLapTime !== w.previousTime) {
        completed = {
          lapNumber: w.lapNumber,
          time: tick.lapLastLapTime,
          flags: w.flags,
          trackWetness: w.trackWetness,
          startTick: w.startTick,
        };
        this.awaiting = null;
      } else if (tick.sessionTime - w.crossedAt > LAP_TIME_WAIT_S) {
        // iRacing never published a time: record our own measurement, marked invalid.
        const measured = w.crossedAt - w.startTick.sessionTime;
        if (measured > 0) {
          completed = {
            lapNumber: w.lapNumber,
            time: Number(measured.toFixed(3)),
            flags: [...w.flags, 'invalid'],
            trackWetness: w.trackWetness,
            startTick: w.startTick,
          };
        }
        this.awaiting = null;
      }
    }

    if (tick.lapCompleted > prev.lapCompleted && this.lapStart) {
      const flags = [...this.flags];
      const trackWetness = this.wetness;
      const published = tick.lapLastLapTime > 0 && tick.lapLastLapTime !== prev.lapLastLapTime;
      if (published && !completed) {
        // The official time arrived in the same sample as the line crossing.
        completed = {
          lapNumber: tick.lapCompleted,
          time: tick.lapLastLapTime,
          flags,
          trackWetness,
          startTick: this.lapStart,
        };
      } else {
        this.awaiting = {
          lapNumber: tick.lapCompleted,
          flags,
          trackWetness,
          startTick: this.lapStart,
          previousTime: prev.lapLastLapTime,
          crossedAt: tick.sessionTime,
        };
      }
      this.lapStart = tick;
      this.flags = new Set();
      this.wetness = 0;
    }

    this.observe(prev, tick);
    return completed;
  }

  private observe(prev: TelemetryTick, tick: TelemetryTick): void {
    this.wetness = Math.max(this.wetness, tick.trackWetness);
    if (tick.onPitRoad) this.flags.add('pit');
    if (tick.trackSurface === TrackSurface.OffTrack) this.flags.add('off-track');
    if (tick.incidentCount > prev.incidentCount) this.flags.add('incident');
    if (tick.towTime > 0 || !tick.isOnTrack) this.flags.add('reset');
  }
}
