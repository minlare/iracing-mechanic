// Shared domain types. Pure data: no Electron, Node or SDK imports.

/** iRacing track surface values (irsdk_TrkLoc). */
export const TrackSurface = {
  NotInWorld: -1,
  OffTrack: 0,
  InPitStall: 1,
  ApproachingPits: 2,
  OnTrack: 3,
} as const;

/** iRacing's track wetness scale (irsdk_TrackWetness), index = telemetry value. */
export const WETNESS_NAMES = [
  'Unknown',
  'Dry',
  'Mostly dry',
  'Very lightly wet',
  'Lightly wet',
  'Moderately wet',
  'Very wet',
  'Extremely wet',
] as const;

/**
 * Lap times are only recorded on a completely dry track: iRacing's "Dry" level,
 * or "Unknown" for sessions that report no wetness at all.
 */
export function isDryTrack(wetness: number): boolean {
  return wetness <= 1;
}

/** Wet-weather tyres, going by the compound name iRacing reports. An unnamed compound counts as dry. */
export function isWetTyre(compoundName: string): boolean {
  return /wet|rain/i.test(compoundName);
}

/**
 * Why lap times are not being recorded right now, or null when they are.
 * A lap only counts when the track is fully dry for the whole lap and the car is on dry tyres.
 */
export function notRecordingReason(trackWetness: number, compoundName: string): string | null {
  if (!isDryTrack(trackWetness)) return `Track is not dry (${wetnessName(trackWetness).toLowerCase()})`;
  if (isWetTyre(compoundName)) return 'Wet tyres fitted';
  return null;
}

export function wetnessName(wetness: number): string {
  return WETNESS_NAMES[wetness] ?? 'Unknown';
}

/** One telemetry sample, reduced to what the tracker needs. */
export interface TelemetryTick {
  sessionTime: number;
  sessionNum: number;
  lapCompleted: number;
  /** Seconds. Zero or negative when iRacing has no time for the last lap. */
  lapLastLapTime: number;
  isOnTrack: boolean;
  onPitRoad: boolean;
  trackSurface: number;
  incidentCount: number;
  towTime: number;
  tireCompound: number;
  tireSetsUsed: number;
  fuelLevel: number;
  trackTemp: number;
  airTemp: number;
  trackWetness: number;
  /** Carcass temps [left, middle, right] per corner, when the sim provides them. */
  tyreTemps?: TyreTemps;
}

export interface TyreTemps {
  LF: number[];
  RF: number[];
  LR: number[];
  RR: number[];
}

/** Session-level info, sent whenever the sim's session info changes. */
export interface SessionSnapshot {
  carId: number;
  carName: string;
  trackId: number;
  trackName: string;
  trackConfig: string;
  /** Session type by session number, e.g. { 0: 'Practice', 1: 'Race' }. */
  sessionTypes: Record<number, string>;
  setupFileName: string;
  /** Tyre compound names by compound index, when the car has more than one. */
  compoundNames: Record<number, string>;
  /** Raw CarSetup tree from the session info. */
  carSetup: unknown;
}

export type ParamKind = 'setting' | 'readout';

export interface ParamValue {
  raw: string;
  num?: number;
  unit?: string;
  /** Readouts (tyre temps, wear, corner weights, fuel) are stored but ignored for identity and diffs. */
  kind: ParamKind;
}

export type SetupParams = Record<string, ParamValue>;

/** Facts recorded about a lap at the time it was driven. */
export type LapFlag = 'first-lap' | 'pit' | 'off-track' | 'incident' | 'reset' | 'invalid';

/** Why a lap is left out of the averages. Flags plus the rules evaluated at read time. */
export type ExcludeReason = LapFlag | 'warm-up' | 'slow' | 'manual';

export interface Lap {
  lapNumber: number;
  time: number;
  flags: LapFlag[];
  override?: 'include' | 'exclude';
  fuel: number;
  trackTemp: number;
  airTemp: number;
  trackWetness: number;
  at: string;
}

export interface Stint {
  id: string;
  startedAt: string;
  sessionType: string;
  compound: number;
  compoundName: string;
  laps: Lap[];
  /** Tyre carcass temps read on returning to the pit stall. */
  pitTyreTemps?: TyreTemps;
}

export interface SetupRecord {
  /** Fingerprint of the setting values. */
  id: string;
  /** Auto label: A, B, C… */
  label: string;
  name?: string;
  notes?: string;
  fileName: string;
  createdAt: string;
  params: SetupParams;
  stints: Stint[];
}

export interface ComboFile {
  version: 1;
  key: string;
  carId: number;
  carName: string;
  trackId: number;
  trackName: string;
  trackConfig: string;
  /** Per-combo override of the warm-up lap count. */
  warmupLaps?: number;
  setups: SetupRecord[];
}

export interface Settings {
  /** Flying laps excluded at the start of each tyre stint, after the out-lap. */
  warmupLaps: number;
  /** Laps slower than the setup's best by more than this percentage are excluded. */
  slowCutoffPct: number;
  opacity: number;
  view: 'compact' | 'compare';
  locked: boolean;
  position?: { x: number; y: number };
  /** Window size per view, once the user has resized it. */
  sizes?: Partial<Record<'compact' | 'compare', { width: number; height: number }>>;
}

export const DEFAULT_SETTINGS: Settings = {
  warmupLaps: 1,
  slowCutoffPct: 3,
  opacity: 0.92,
  view: 'compare',
  locked: false,
};

/** The setup currently on the car, whether or not it has been saved yet. */
export interface CurrentSetup {
  id: string;
  fileName: string;
  params: SetupParams;
  /** True until the first lap completes on it; unsaved setups are not in the combo file. */
  pending: boolean;
  stintId: string | null;
  compound: number;
  compoundName: string;
  /** Latest track wetness seen (iRacing scale). */
  trackWetness: number;
}

/** Where the auto-updater is at. `ready` means the new version installs when the app quits. */
export type UpdateStatus =
  | { state: 'idle' | 'checking' | 'current' }
  | { state: 'downloading' | 'ready'; version: string }
  | { state: 'error'; message: string };

export interface LiveState {
  connected: boolean;
  mock: boolean;
  version: string;
  update: UpdateStatus;
  combo: ComboFile | null;
  current: CurrentSetup | null;
  lastLap: { setupId: string; stintId: string; lap: Lap } | null;
  settings: Settings;
}
