import { useState } from 'react';
import { diffSetups, paramLabel } from '../core/setupDiff';
import { formatLapTime, type ClassifiedLap, type SetupSummary } from '../core/stats';
import type { ComboFile, SetupRecord, Stint } from '../core/types';

const REASON_TEXT: Record<string, string> = {
  'first-lap': 'out-lap',
  pit: 'pit lap',
  'off-track': 'off track',
  incident: 'incident',
  reset: 'reset / tow',
  invalid: 'no official time',
  'warm-up': 'tyre warm-up',
  slow: 'too slow',
  manual: 'excluded by you',
};

function Changes({ combo, setup }: { combo: ComboFile; setup: SetupRecord }) {
  const others = combo.setups.filter((s) => s.id !== setup.id);
  const index = combo.setups.indexOf(setup);
  const [baselineId, setBaselineId] = useState<string | undefined>(combo.setups[index - 1]?.id ?? others[0]?.id);
  const baseline = others.find((s) => s.id === baselineId);

  if (!baseline) return <p className="muted">First setup recorded: nothing to compare against yet.</p>;
  const changes = diffSetups(baseline.params, setup.params);

  return (
    <div className="changes">
      <h4>
        Changes vs{' '}
        <select value={baseline.id} onChange={(e) => setBaselineId(e.target.value)} onClick={(e) => e.stopPropagation()}>
          {others.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
              {s.name ? ` · ${s.name}` : ''}
            </option>
          ))}
        </select>
      </h4>
      {changes.length === 0 && <p className="muted">Identical settings.</p>}
      <ul>
        {changes.map((c) => (
          <li key={c.path} title={c.path}>
            <span>{c.label}</span>
            <span className="muted">{c.from ?? '—'}</span>
            <span>→</span>
            <b>{c.to ?? '—'}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StintLaps({ setupId, stint, laps }: { setupId: string; stint: Stint; laps: ClassifiedLap[] }) {
  const cond = stint.laps[0];
  const toggle = (l: ClassifiedLap): void => {
    const next = l.lap.override ? null : l.counted ? 'exclude' : 'include';
    window.overlay.setLapOverride(setupId, stint.id, l.index, next);
  };
  return (
    <div className="stint">
      <div className="muted">
        {new Date(stint.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
        {stint.sessionType ? ` · ${stint.sessionType}` : ''}
        {cond ? ` · track ${cond.trackTemp.toFixed(0)}° · air ${cond.airTemp.toFixed(0)}° · fuel ${cond.fuel.toFixed(1)}` : ''}
        {stint.pitTyreTemps ? ` · tyres in pits ${Object.values(stint.pitTyreTemps).map((t) => Math.round(t[1])).join('/')}°` : ''}
      </div>
      <div className="laps">
        {laps.map((l) => (
          <button
            key={l.index}
            className={`lap ${l.counted ? '' : 'out'} ${l.lap.override ? 'manual' : ''}`}
            title={`Lap ${l.lap.lapNumber}: ${l.counted ? 'counted' : REASON_TEXT[l.reason ?? ''] ?? l.reason}${
              l.lap.override ? ' (your choice, click to reset)' : l.counted ? '. Click to exclude' : '. Click to include'
            }`}
            onClick={() => toggle(l)}
          >
            {formatLapTime(l.lap.time)}
            {!l.counted && <small>{REASON_TEXT[l.reason ?? ''] ?? l.reason}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

function AllValues({ setup }: { setup: SetupRecord }) {
  const groups = new Map<string, [string, string][]>();
  for (const [path, p] of Object.entries(setup.params)) {
    if (p.kind !== 'setting') continue;
    const cut = path.lastIndexOf('/');
    const group = cut > 0 ? path.slice(0, cut) : 'General';
    groups.set(group, [...(groups.get(group) ?? []), [paramLabel(path).split(' · ').pop()!, p.raw]]);
  }
  return (
    <details className="all-values">
      <summary>All setup values</summary>
      <div className="groups">
        {[...groups].map(([group, values]) => (
          <div key={group}>
            <h5>{paramLabel(group)}</h5>
            {values.map(([k, v]) => (
              <div key={k} className="kv">
                <span className="muted">{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}

export function SetupDetail({ combo, row }: { combo: ComboFile; row: SetupSummary }) {
  const setup = combo.setups.find((s) => s.id === row.setupId)!;
  const stints = setup.stints.filter((s) => s.compound === row.compound);

  return (
    <div className="setup-detail" onClick={(e) => e.stopPropagation()}>
      <div className="meta">
        <input
          key={`${setup.id}-name-${setup.name ?? ''}`}
          defaultValue={setup.name ?? ''}
          placeholder={`Name (file: ${setup.fileName || 'none'})`}
          onBlur={(e) => e.target.value !== (setup.name ?? '') && window.overlay.updateSetup(setup.id, { name: e.target.value })}
        />
        <input
          key={`${setup.id}-notes-${setup.notes ?? ''}`}
          className="notes"
          defaultValue={setup.notes ?? ''}
          placeholder="Notes: how did it feel?"
          onBlur={(e) => e.target.value !== (setup.notes ?? '') && window.overlay.updateSetup(setup.id, { notes: e.target.value })}
        />
        {row.stdDev !== null && <span className="muted" title="Spread of counted laps">± {row.stdDev.toFixed(3)}s</span>}
      </div>
      <Changes combo={combo} setup={setup} />
      <h4>Laps</h4>
      {stints.map((stint) => (
        <StintLaps key={stint.id} setupId={setup.id} stint={stint} laps={row.laps.filter((l) => l.stintId === stint.id)} />
      ))}
      <AllValues setup={setup} />
    </div>
  );
}
