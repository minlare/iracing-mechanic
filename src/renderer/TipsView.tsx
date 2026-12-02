import { useMemo, useState } from 'react';
import { PARAM_TIPS, SYMPTOM_TIPS, tipsForSetup } from '../core/tips';
import type { LiveState } from '../core/types';

export function TipsView({ state }: { state: LiveState }) {
  const [mode, setMode] = useState<'change' | 'problem'>('change');
  const [query, setQuery] = useState('');
  const [onlyCar, setOnlyCar] = useState(true);

  // Use the setup on the car, or the most recent saved one, to know which settings this car has.
  const params = state.current?.params ?? state.combo?.setups[state.combo.setups.length - 1]?.params;
  const available = useMemo(() => (params ? tipsForSetup(params) : null), [params]);

  const q = query.trim().toLowerCase();
  const hit = (...text: (string | undefined)[]): boolean => !q || text.some((t) => t?.toLowerCase().includes(q));

  const paramTips = PARAM_TIPS.filter((t) => hit(t.title, t.more, t.less, t.note)).filter(
    (t) => !onlyCar || !available || q || available.has(t.id),
  );
  const symptomTips = SYMPTOM_TIPS.filter((t) => hit(t.symptom, ...t.tries));

  return (
    <div className="tips">
      <div className="tips-bar">
        <button className={mode === 'change' ? 'active' : ''} onClick={() => setMode('change')}>
          What a change does
        </button>
        <button className={mode === 'problem' ? 'active' : ''} onClick={() => setMode('problem')}>
          Fix a problem
        </button>
        <input placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
        {mode === 'change' && available && (
          <label className="muted">
            <input type="checkbox" checked={onlyCar} onChange={(e) => setOnlyCar(e.target.checked)} /> this car only
          </label>
        )}
      </div>

      <div className="tips-list">
        {mode === 'change' &&
          paramTips.map((t) => (
            <article key={t.id}>
              <h4>{t.title}</h4>
              <p>
                <span className="dir up">More</span>
                {t.more}
              </p>
              <p>
                <span className="dir down">Less</span>
                {t.less}
              </p>
              {t.note && <p className="muted">{t.note}</p>}
            </article>
          ))}
        {mode === 'problem' &&
          symptomTips.map((t) => (
            <article key={t.id}>
              <h4>{t.symptom}</h4>
              <ol>
                {t.tries.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
            </article>
          ))}
        {(mode === 'change' ? paramTips : symptomTips).length === 0 && <p className="muted">No tips match.</p>}
      </div>
      <p className="tips-foot muted">
        Rules of thumb: usual effects, not guarantees. Change one thing at a time and let the lap times decide.
      </p>
    </div>
  );
}
