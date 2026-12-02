import { useEffect, useMemo, useState } from 'react';
import { summarise, warmupLapsFor } from '../core/stats';
import type { LiveState } from '../core/types';
import { CompactView } from './CompactView';
import { CompareView } from './CompareView';
import { SettingsPanel } from './SettingsPanel';
import { TipsView } from './TipsView';

export function App() {
  const [state, setState] = useState<LiveState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [tab, setTab] = useState<'compare' | 'tips'>('compare');

  useEffect(() => {
    void window.overlay.getState().then(setState);
    return window.overlay.onState(setState);
  }, []);

  const rows = useMemo(() => (state?.combo ? summarise(state.combo, state.settings) : []), [state]);
  if (!state) return null;

  const { combo, settings, connected } = state;
  const compact = settings.view === 'compact';
  const title = combo ? `${combo.carName} · ${combo.trackName}${combo.trackConfig ? ` ${combo.trackConfig}` : ''}` : 'iRacing Mechanic';

  return (
    <div className={`panel ${compact ? 'compact' : ''} ${settings.locked ? 'locked' : ''}`}>
      <header>
        <span className={`dot ${connected ? 'on' : ''}`} title={connected ? 'Connected to iRacing' : 'Waiting for iRacing'} />
        <span className="title">{title}</span>
        {state.mock && <span className="tag">mock</span>}
        {settings.locked ? (
          <span className="hint">locked · Ctrl+Shift+L</span>
        ) : (
          <nav>
            <button title="Switch view (Ctrl+Shift+M)" onClick={() => window.overlay.updateSettings({ view: compact ? 'compare' : 'compact' })}>
              {compact ? 'Compare' : 'Compact'}
            </button>
            {!compact && (
              <button className={showSettings ? 'active' : ''} onClick={() => setShowSettings((v) => !v)}>
                Settings
              </button>
            )}
            <button title="Click-through (Ctrl+Shift+L)" onClick={() => window.overlay.updateSettings({ locked: true })}>
              Lock
            </button>
            <button title="Quit" onClick={() => window.overlay.quit()}>
              ✕
            </button>
          </nav>
        )}
      </header>

      {compact ? (
        <CompactView state={state} rows={rows} />
      ) : (
        <>
          {showSettings && <SettingsPanel state={state} />}
          <div className="tabs">
            <button className={tab === 'compare' ? 'active' : ''} onClick={() => setTab('compare')}>
              Setups
            </button>
            <button className={tab === 'tips' ? 'active' : ''} onClick={() => setTab('tips')}>
              Tips
            </button>
          </div>
          {tab === 'compare' ? <CompareView state={state} rows={rows} /> : <TipsView state={state} />}
          <footer>
            <span className="version">
              {state.update.state === 'ready' ? (
                <button title="Otherwise it installs when you quit" onClick={() => window.overlay.installUpdate()}>
                  Restart to update to {state.update.version}
                </button>
              ) : state.update.state === 'downloading' ? (
                `downloading ${state.update.version}…`
              ) : (
                <span title={state.update.state === 'error' ? `Update check failed: ${state.update.message}` : undefined}>
                  v{state.version}
                  {state.update.state === 'error' ? ' · update check failed' : ''}
                </span>
              )}
            </span>
            {combo ? (
              <>
                Clean laps only · warm-up {warmupLapsFor(combo, settings)} lap
                {warmupLapsFor(combo, settings) === 1 ? '' : 's'} per stint · slower than best +{settings.slowCutoffPct}% ignored
              </>
            ) : (
              'Data is stored on this PC only'
            )}
          </footer>
        </>
      )}
    </div>
  );
}
