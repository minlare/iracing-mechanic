import type { SetupParams } from './types';

export interface ParamChange {
  path: string;
  label: string;
  from?: string;
  to?: string;
  /** Numeric change, when both sides are numbers in the same unit. */
  delta?: number;
}

const spaced = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

/** "Chassis/LeftFront/SpringRate" -> "Left Front · Spring Rate" */
export function paramLabel(path: string): string {
  const parts = path.split('/').map(spaced);
  return (parts.length > 2 ? parts.slice(-2) : parts).join(' · ');
}

/** Setting-level differences going from `from` to `to`. Readouts are ignored. */
export function diffSetups(from: SetupParams, to: SetupParams): ParamChange[] {
  const paths = new Set([...Object.keys(from), ...Object.keys(to)]);
  const changes: ParamChange[] = [];
  for (const path of [...paths].sort()) {
    const a = from[path];
    const b = to[path];
    if ((a ?? b).kind !== 'setting') continue;
    if (a?.raw === b?.raw) continue;
    const change: ParamChange = { path, label: paramLabel(path), from: a?.raw, to: b?.raw };
    if (a?.num !== undefined && b?.num !== undefined && a.unit === b.unit) {
      change.delta = Number((b.num - a.num).toFixed(4));
    }
    changes.push(change);
  }
  return changes;
}
