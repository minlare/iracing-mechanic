import { describe, expect, it } from 'vitest';
import { diffSetups } from '../src/core/setupDiff';
import { fingerprint, flattenSetup } from '../src/core/setupFingerprint';
import { SessionTracker, comboKey, setupLabel } from '../src/core/sessionTracker';
import { Sim, mockSession, mockSetup } from '../src/core/sim';
import { formatDelta, formatLapTime, summarise } from '../src/core/stats';
import { PARAM_TIPS, SYMPTOM_TIPS, tipsForSetup } from '../src/core/tips';
import { DEFAULT_SETTINGS, isDryTrack, notRecordingReason, type ComboFile, type Settings } from '../src/core/types';

function play(sim: Sim, stored: ComboFile | null = null) {
  const saves: ComboFile[] = [];
  const tracker = new SessionTracker({
    loadCombo: () => stored,
    saveCombo: (c) => saves.push(JSON.parse(JSON.stringify(c))),
    onChange: () => {},
  });
  for (const e of sim.events) {
    if ('session' in e) tracker.onSession(e.session);
    else tracker.onTick(e.tick);
  }
  return { tracker, saves, combo: tracker.combo! };
}

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...patch });
const fp = (o: Parameters<typeof mockSetup>[0]) => fingerprint(flattenSetup(mockSetup(o)));

describe('setup fingerprint', () => {
  it('ignores tyre readouts, update count, fuel and corner weights', () => {
    expect(fp({ hotPressure: 221, tread: 93, updateCount: 9, fuel: 35 })).toBe(fp({}));
  });

  it('changes when a setting changes', () => {
    expect(fp({ frontPressure: 200 })).not.toBe(fp({}));
    expect(fp({ rearArb: 'Soft' })).not.toBe(fp({}));
  });

  it('parses numbers and units', () => {
    const p = flattenSetup(mockSetup());
    expect(p['Tires/LeftFront/ColdPressure']).toEqual({ raw: '207 kPa', num: 207, unit: 'kPa', kind: 'setting' });
    expect(p['Chassis/Rear/AntiRollBar']).toEqual({ raw: 'Unhooked', kind: 'setting' });
    expect(p['Chassis/Rear/FuelLevel'].kind).toBe('readout');
  });
});

describe('setup diff', () => {
  it('lists every changed setting and nothing else', () => {
    const a = flattenSetup(mockSetup());
    const b = flattenSetup(mockSetup({ frontCamber: -3.0, rearArb: 'Soft', hotPressure: 230, fuel: 40 }));
    const changes = diffSetups(a, b);
    expect(changes.map((c) => c.path)).toEqual([
      'Chassis/LeftFront/Camber',
      'Chassis/Rear/AntiRollBar',
      'Chassis/RightFront/Camber',
    ]);
    expect(changes[0]).toMatchObject({ label: 'Left Front · Camber', from: '-2.7 deg', to: '-3.0 deg', delta: -0.3 });
    expect(changes[1]).toMatchObject({ from: 'Unhooked', to: 'Soft' });
  });
});

describe('session tracker', () => {
  it('records laps with out-lap flagged and conditions attached', () => {
    const sim = new Sim().session(mockSession()).garage().enterCar().outLap().laps(60.5, 60.2, 60.3).pitIn();
    const { combo } = play(sim);
    expect(combo.key).toBe('mazda-mx-5-cup__lime-rock-park-full-course');
    expect(combo.setups).toHaveLength(1);
    const [stint] = combo.setups[0].stints;
    expect(stint.laps.map((l) => l.time)).toEqual([95, 60.5, 60.2, 60.3]);
    expect(stint.laps[0].flags).toEqual(['first-lap', 'pit']);
    expect(stint.laps[1].flags).toEqual([]);
    expect(stint.laps[1].trackTemp).toBe(31);
    expect(stint.compoundName).toBe('Hard');
    expect(stint.pitTyreTemps?.LF).toEqual([85, 82, 80]);
  });

  it('does not store a setup until a lap has been completed on it', () => {
    const sim = new Sim().session(mockSession()).garage().enterCar();
    const first = play(sim);
    expect(first.saves).toHaveLength(0);
    expect(first.combo.setups).toHaveLength(0);
    expect(first.tracker.current?.pending).toBe(true);

    // Garage edits that are never driven leave no trace.
    const sim2 = new Sim()
      .session(mockSession())
      .garage()
      .session(mockSession({ frontPressure: 190 }))
      .session(mockSession({ frontPressure: 195, rearArb: 'Soft' }))
      .enterCar()
      .outLap();
    const second = play(sim2);
    expect(second.combo.setups).toHaveLength(1);
    expect(second.combo.setups[0].id).toBe(fp({ frontPressure: 195, rearArb: 'Soft' }));
    expect(second.tracker.current?.pending).toBe(false);
  });

  it('starts a new group on a setup change and treats several edits as one setup', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .laps(60.5, 60.4)
      .pitIn()
      .garage()
      .session(mockSession({ frontCamber: -3.0, rearArb: 'Soft', hotPressure: 222, tread: 96, updateCount: 2 }))
      .enterCar()
      .outLap()
      .laps(60.1, 60.0);
    const { combo } = play(sim);
    expect(combo.setups.map((s) => s.label)).toEqual(['A', 'B']);
    expect(combo.setups[1].stints[0].laps.map((l) => l.time)).toEqual([95, 60.1, 60]);
    expect(diffSetups(combo.setups[0].params, combo.setups[1].params)).toHaveLength(3);
  });

  it('keeps the same setup when only tyre readouts changed between runs', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .laps(60.5)
      .pitIn()
      .garage()
      .session(mockSession({ hotPressure: 222, tread: 96, updateCount: 2 }))
      .enterCar()
      .outLap()
      .laps(60.1);
    const { combo } = play(sim);
    expect(combo.setups).toHaveLength(1);
    expect(combo.setups[0].stints).toHaveLength(2);
  });

  it('rejoins an existing group when a setup comes back', () => {
    const a = mockSession();
    const b = mockSession({ frontPressure: 195 });
    const sim = new Sim()
      .session(a)
      .enterCar()
      .outLap()
      .laps(60.5)
      .garage()
      .session(b)
      .enterCar()
      .outLap()
      .laps(60.2)
      .garage()
      .session(a)
      .enterCar()
      .outLap()
      .laps(60.4);
    const { combo } = play(sim);
    expect(combo.setups.map((s) => s.stints.length)).toEqual([2, 1]);
  });

  it('rejoins a setup loaded from disk', () => {
    const first = play(new Sim().session(mockSession()).enterCar().outLap().laps(60.5));
    const stored = first.saves[first.saves.length - 1];
    const second = play(new Sim().session(mockSession()).enterCar().outLap().laps(60.3), stored);
    expect(second.combo.setups).toHaveLength(1);
    expect(second.combo.setups[0].stints).toHaveLength(2);
  });

  it('starts a new stint when tyres are changed', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .laps(60.5, 60.4)
      .pitIn()
      .changeTyres(1)
      .outLap()
      .laps(68.2);
    const { combo } = play(sim);
    const stints = combo.setups[0].stints;
    expect(stints.map((s) => s.compoundName)).toEqual(['Hard', 'Soft']);
    expect(stints[1].laps[0].flags).toContain('first-lap');
    // The in-lap is cut short by the tyre change and never recorded.
    expect(stints[0].laps).toHaveLength(3);
  });

  it('flags off-track, incident and untimed laps', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .lap({ time: 61, offTrack: true })
      .lap({ time: 62, incident: true })
      .lap({ time: 60.4, lateTime: true })
      .lap({ time: 70, noTime: true })
      .idle(5);
    const { combo } = play(sim);
    const laps = combo.setups[0].stints[0].laps;
    expect(laps.map((l) => l.flags)).toEqual([['first-lap', 'pit'], ['off-track'], ['incident'], [], ['invalid']]);
    expect(laps[4].time).toBeCloseTo(70, 0);
  });
});

describe('stats', () => {
  const combo = () =>
    play(
      new Sim()
        .session(mockSession())
        .enterCar()
        .outLap()
        .laps(61.5, 60.4, 60.2, 60.6)
        .lap({ time: 60.1, offTrack: true })
        .lap(64.0) // let someone through
        .lap(60.3)
        .pitIn()
        .garage()
        .session(mockSession({ frontPressure: 195 }))
        .enterCar()
        .outLap()
        .laps(61.0, 60.0, 59.8),
    ).combo;

  it('counts only clean, warm, representative laps', () => {
    const [a, b] = summarise(combo(), settings());
    expect(a.laps.map((l) => l.reason)).toEqual([
      'first-lap',
      'warm-up',
      undefined,
      undefined,
      undefined,
      'off-track',
      'slow',
      undefined,
    ]);
    expect(a.counted).toBe(4);
    expect(a.best).toBe(60.2);
    expect(a.average).toBeCloseTo((60.4 + 60.2 + 60.6 + 60.3) / 4, 6);
    expect(a.excluded).toEqual({ 'first-lap': 1, 'warm-up': 1, 'off-track': 1, slow: 1 });
    expect(a.lowConfidence).toBe(false);

    expect(b.counted).toBe(2);
    expect(b.lowConfidence).toBe(true);
    expect(b.bestDelta).toBe(0);
    expect(a.bestDelta).toBeCloseTo(0.4, 6);
    expect(a.averageDelta).toBeCloseTo(60.375 - 59.9, 6);
  });

  it('re-evaluates the slow cutoff when a faster lap arrives or the cutoff changes', () => {
    const sim = new Sim().session(mockSession()).enterCar().outLap().laps(62, 61.9, 61.5);
    const before = summarise(play(sim).combo, settings({ slowCutoffPct: 1 }));
    expect(before[0].laps.map((l) => l.reason)).toEqual(['first-lap', 'warm-up', undefined, undefined]);

    sim.lap(60.0);
    const after = play(sim).combo;
    expect(summarise(after, settings({ slowCutoffPct: 1 }))[0].laps.map((l) => l.reason)).toEqual([
      'first-lap',
      'warm-up',
      'slow',
      'slow',
      undefined,
    ]);
    expect(summarise(after, settings({ slowCutoffPct: 5 }))[0].counted).toBe(3);
  });

  it('honours warm-up settings and manual overrides', () => {
    const c = combo();
    expect(summarise(c, settings({ warmupLaps: 0 }))[0].counted).toBe(5);
    c.warmupLaps = 2;
    expect(summarise(c, settings())[0].counted).toBe(3);
    delete c.warmupLaps;

    const laps = c.setups[0].stints[0].laps;
    laps[6].override = 'include'; // the 64.0
    laps[2].override = 'exclude';
    const [a] = summarise(c, settings());
    expect(a.laps[6].counted).toBe(true);
    expect(a.laps[2].reason).toBe('manual');
    expect(a.counted).toBe(4);
  });

  it('separates compounds within a setup and compares like with like', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .laps(61, 60.4, 60.5)
      .pitIn()
      .changeTyres(1)
      .outLap()
      .laps(69, 68.2, 68.4);
    const rows = summarise(play(sim).combo, settings());
    expect(rows.map((r) => [r.compoundName, r.best, r.bestDelta])).toEqual([
      ['Hard', 60.4, 0],
      ['Soft', 68.2, 0],
    ]);
  });
});

describe('track conditions', () => {
  it('treats only Dry and Unknown as a dry track', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(isDryTrack)).toEqual([true, true, false, false, false, false, false, false]);
  });

  it('ignores laps once the track is anything but completely dry', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .laps(61, 60.4)
      .lap(60.5)
      .wetness(2) // "Mostly dry" from here: these two laps are ignored
      .laps(60.9, 61.4)
      .wetness(1) // dries just after the line, so the lap that began damp is ignored too
      .laps(60.6, 60.3);
    const { combo, tracker } = play(sim);
    expect(combo.setups[0].stints[0].laps.map((l) => l.time)).toEqual([95, 61, 60.4, 60.5, 60.3]);
    expect(tracker.current?.trackWetness).toBe(1);
  });

  it('ignores laps on wet tyres even when the track is dry', () => {
    const sim = new Sim()
      .session(mockSession())
      .enterCar()
      .outLap()
      .laps(61, 60.4)
      .pitIn()
      .changeTyres(2)
      .outLap()
      .laps(66, 65.2)
      .pitIn()
      .changeTyres(0)
      .outLap()
      .laps(61, 60.2);
    const { combo, tracker } = play(sim);
    const stints = combo.setups[0].stints;
    expect(stints.map((s) => s.compoundName)).toEqual(['Hard', 'Hard']);
    expect(stints.map((s) => s.laps.length)).toEqual([3, 3]);
    expect(tracker.current?.compoundName).toBe('Hard');
  });

  it('explains why recording is off', () => {
    expect(notRecordingReason(1, 'Hard')).toBeNull();
    expect(notRecordingReason(0, '')).toBeNull();
    expect(notRecordingReason(3, 'Hard')).toBe('Track is not dry (very lightly wet)');
    expect(notRecordingReason(1, 'Wet')).toBe('Wet tyres fitted');
  });

  it('does not store a setup that has only been driven on a wet track', () => {
    const sim = new Sim().session(mockSession()).wetness(5).enterCar().outLap().laps(70, 69.2, 69.4);
    const { combo, saves, tracker } = play(sim);
    expect(combo.setups).toHaveLength(0);
    expect(saves).toHaveLength(0);
    expect(tracker.current).toMatchObject({ pending: true, trackWetness: 5 });
    expect(tracker.lastLap).toBeNull();
  });
});

describe('helpers', () => {
  it('formats times, deltas, labels and keys', () => {
    expect(formatLapTime(83.4567)).toBe('1:23.457');
    expect(formatLapTime(59.9996)).toBe('1:00.000');
    expect(formatLapTime(45.2)).toBe('45.200');
    expect(formatLapTime(null)).toBe('–');
    expect(formatDelta(0.1234)).toBe('+0.123');
    expect(formatDelta(-0.5)).toBe('−0.500');
    expect([0, 25, 26, 27].map(setupLabel)).toEqual(['A', 'Z', 'AA', 'AB']);
    expect(comboKey({ carName: 'Porsche 911 GT3 R (992)', trackName: 'Spa', trackConfig: '' })).toBe(
      'porsche-911-gt3-r-992__spa',
    );
  });
});

describe('tips', () => {
  it('offers only the tips whose settings exist on the car', () => {
    const ids = tipsForSetup(flattenSetup(mockSetup()));
    expect([...ids].sort()).toEqual(['camber', 'front-arb', 'front-toe', 'pressure', 'rear-arb', 'rear-toe', 'ride-height']);
  });

  it('has unique ids and complete content', () => {
    expect(new Set(PARAM_TIPS.map((t) => t.id)).size).toBe(PARAM_TIPS.length);
    expect(new Set(SYMPTOM_TIPS.map((t) => t.id)).size).toBe(SYMPTOM_TIPS.length);
    for (const t of PARAM_TIPS) expect(t.more && t.less).toBeTruthy();
    for (const t of SYMPTOM_TIPS) expect(t.tries.length).toBeGreaterThan(1);
  });
});
