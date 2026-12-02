import type { ParamKind, ParamValue, SetupParams } from './types';

/**
 * Keys that change without the driver editing the setup. They are kept as
 * readouts but never affect a setup's identity. Matched on the last path
 * segment so the list works across cars with different section layouts.
 */
const READOUT_PATTERNS: RegExp[] = [
  /^UpdateCount$/i,
  /LastHotPressure/i,
  /LastTemps/i,
  /TreadRemaining/i,
  /CornerWeight/i,
  /^FuelLevel$/i,
];

export function paramKind(path: string): ParamKind {
  const key = path.slice(path.lastIndexOf('/') + 1);
  return READOUT_PATTERNS.some((re) => re.test(key)) ? 'readout' : 'setting';
}

function parseValue(raw: string): Pick<ParamValue, 'num' | 'unit'> {
  const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*(.*)$/.exec(raw);
  if (!m) return {};
  const unit = m[2].trim();
  return unit ? { num: Number(m[1]), unit } : { num: Number(m[1]) };
}

/** Flatten the CarSetup tree into `Section/Sub/Key` paths. */
export function flattenSetup(carSetup: unknown): SetupParams {
  const out: SetupParams = {};
  const walk = (node: unknown, path: string): void => {
    if (node === null || node === undefined) return;
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        walk(v, path ? `${path}/${k}` : k);
      }
      return;
    }
    const raw = String(node);
    out[path] = { raw, ...parseValue(raw), kind: paramKind(path) };
  };
  walk(carSetup, '');
  return out;
}

/** FNV-1a, run twice with different seeds for a 64-bit result. Pure JS so it runs anywhere. */
function hash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}

/** Identity of a setup: a hash over its setting values only. */
export function fingerprint(params: SetupParams): string {
  const lines = Object.keys(params)
    .filter((p) => params[p].kind === 'setting')
    .sort()
    .map((p) => `${p}=${params[p].raw}`);
  return hash(lines.join('\n'));
}

/** True when the tree holds at least one real setting (the sim sends an empty CarSetup before the car loads). */
export function hasSettings(params: SetupParams): boolean {
  return Object.values(params).some((p) => p.kind === 'setting');
}
