import { warmupLapsFor } from '../core/stats';
import type { LiveState } from '../core/types';

export function SettingsPanel({ state }: { state: LiveState }) {
  const { settings, combo } = state;
  const num = (v: string): number | null => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));

  return (
    <section className="settings">
      <label title="Flying laps ignored at the start of every tyre stint, after the out-lap">
        Warm-up laps
        <input
          type="number"
          min={0}
          max={10}
          value={settings.warmupLaps}
          onChange={(e) => {
            const v = num(e.target.value);
            if (v !== null) window.overlay.updateSettings({ warmupLaps: v });
          }}
        />
      </label>
      {combo && (
        <label title="Override the warm-up lap count for this car and track only. Leave empty to use the default.">
          …this car/track
          <input
            type="number"
            min={0}
            max={10}
            placeholder={String(settings.warmupLaps)}
            value={combo.warmupLaps ?? ''}
            onChange={(e) => window.overlay.setComboWarmup(num(e.target.value))}
          />
        </label>
      )}
      <label title="Laps slower than the setup's own best lap by more than this are ignored">
        Slow-lap cutoff %
        <input
          type="number"
          min={0.5}
          max={50}
          step={0.5}
          value={settings.slowCutoffPct}
          onChange={(e) => {
            const v = num(e.target.value);
            if (v !== null && v > 0) window.overlay.updateSettings({ slowCutoffPct: v });
          }}
        />
      </label>
      <label>
        Opacity
        <input
          type="range"
          min={0.3}
          max={1}
          step={0.02}
          value={settings.opacity}
          onChange={(e) => window.overlay.updateSettings({ opacity: Number(e.target.value) })}
        />
      </label>
      {combo && <span className="muted">In use here: {warmupLapsFor(combo, settings)} warm-up</span>}
      <button onClick={() => window.overlay.openDataFolder()}>Open data folder</button>
    </section>
  );
}
