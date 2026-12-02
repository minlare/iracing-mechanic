import type { ComboFile, ExcludeReason, Lap, SetupRecord, Settings, Stint } from './types';

export interface ClassifiedLap {
  stintId: string;
  /** Index of the lap within its stint, used to address it for overrides. */
  index: number;
  lap: Lap;
  counted: boolean;
  reason?: ExcludeReason;
}

export interface SetupSummary {
  /** `${setupId}:${compound}` — a setup run on two compounds gives two rows. */
  key: string;
  setupId: string;
  label: string;
  name?: string;
  compound: number;
  compoundName: string;
  best: number | null;
  average: number | null;
  stdDev: number | null;
  counted: number;
  total: number;
  excluded: Partial<Record<ExcludeReason, number>>;
  lowConfidence: boolean;
  /** Gap to the fastest row on best lap and on average. Null when this row has no counted laps. */
  bestDelta: number | null;
  averageDelta: number | null;
  lastDriven: string;
  laps: ClassifiedLap[];
}

export const MIN_CONFIDENT_LAPS = 3;

export function warmupLapsFor(combo: ComboFile, settings: Settings): number {
  return combo.warmupLaps ?? settings.warmupLaps;
}

/** Reason a lap is excluded before the slow-lap cutoff is considered. */
function baseReason(lap: Lap, flyingIndex: number, warmupLaps: number): ExcludeReason | undefined {
  if (lap.override === 'exclude') return 'manual';
  if (lap.override === 'include') return undefined;
  if (lap.flags.length > 0) return lap.flags[0];
  if (flyingIndex < warmupLaps) return 'warm-up';
  return undefined;
}

/**
 * Classify every lap of a group of stints (one setup on one compound).
 * Warm-up is counted per stint; the slow cutoff is relative to the group's own best lap.
 */
export function classifyLaps(stints: Stint[], warmupLaps: number, slowCutoffPct: number): ClassifiedLap[] {
  const out: ClassifiedLap[] = [];
  for (const stint of stints) {
    let flying = 0;
    stint.laps.forEach((lap, index) => {
      const isFlying = !lap.flags.includes('first-lap') && !lap.flags.includes('pit');
      const reason = baseReason(lap, flying, warmupLaps);
      if (isFlying) flying++;
      out.push({ stintId: stint.id, index, lap, counted: !reason, reason });
    });
  }

  const best = Math.min(...out.filter((l) => l.counted).map((l) => l.lap.time));
  if (Number.isFinite(best)) {
    const limit = best * (1 + slowCutoffPct / 100);
    for (const l of out) {
      if (l.counted && l.lap.override !== 'include' && l.lap.time > limit) {
        l.counted = false;
        l.reason = 'slow';
      }
    }
  }
  return out;
}

function summariseGroup(
  setup: SetupRecord,
  stints: Stint[],
  warmupLaps: number,
  slowCutoffPct: number,
): SetupSummary {
  const laps = classifyLaps(stints, warmupLaps, slowCutoffPct);
  const times = laps.filter((l) => l.counted).map((l) => l.lap.time);
  const n = times.length;
  const average = n ? times.reduce((a, b) => a + b, 0) / n : null;
  const stdDev =
    n > 1 && average !== null ? Math.sqrt(times.reduce((a, t) => a + (t - average) ** 2, 0) / (n - 1)) : null;

  const excluded: SetupSummary['excluded'] = {};
  for (const l of laps) if (l.reason) excluded[l.reason] = (excluded[l.reason] ?? 0) + 1;

  const allLaps = stints.flatMap((s) => s.laps);
  return {
    key: `${setup.id}:${stints[0].compound}`,
    setupId: setup.id,
    label: setup.label,
    name: setup.name,
    compound: stints[0].compound,
    compoundName: stints[0].compoundName,
    best: n ? Math.min(...times) : null,
    average,
    stdDev,
    counted: n,
    total: laps.length,
    excluded,
    lowConfidence: n < MIN_CONFIDENT_LAPS,
    bestDelta: null,
    averageDelta: null,
    lastDriven: allLaps.length ? allLaps[allLaps.length - 1].at : stints[0].startedAt,
    laps,
  };
}

/** One row per setup and tyre compound, in the order the setups were first driven. */
export function summarise(combo: ComboFile, settings: Settings): SetupSummary[] {
  const warmupLaps = warmupLapsFor(combo, settings);
  const rows: SetupSummary[] = [];
  for (const setup of combo.setups) {
    const byCompound = new Map<number, Stint[]>();
    for (const stint of setup.stints) {
      byCompound.set(stint.compound, [...(byCompound.get(stint.compound) ?? []), stint]);
    }
    for (const stints of byCompound.values()) {
      rows.push(summariseGroup(setup, stints, warmupLaps, settings.slowCutoffPct));
    }
  }

  // Deltas compare like with like: only rows on the same compound.
  for (const row of rows) {
    const peers = rows.filter((r) => r.compound === row.compound);
    const fastestBest = Math.min(...peers.map((r) => r.best ?? Infinity));
    const fastestAvg = Math.min(...peers.map((r) => r.average ?? Infinity));
    if (row.best !== null) row.bestDelta = row.best - fastestBest;
    if (row.average !== null) row.averageDelta = row.average - fastestAvg;
  }
  return rows;
}

/** 83.4567 -> "1:23.457" */
export function formatLapTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '–';
  const ms = Math.round(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = ((ms % 60000) / 1000).toFixed(3).padStart(6, '0');
  return m > 0 ? `${m}:${s}` : s;
}

/** 0.1234 -> "+0.123" */
export function formatDelta(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '–';
  const rounded = Math.round(seconds * 1000) / 1000;
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : '±'}${Math.abs(rounded).toFixed(3)}`;
}
