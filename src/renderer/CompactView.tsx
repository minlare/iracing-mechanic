import { diffSetups } from '../core/setupDiff';
import { formatDelta, formatLapTime, type SetupSummary } from '../core/stats';
import { notRecordingReason, type LiveState } from '../core/types';

export function CompactView({ state, rows }: { state: LiveState; rows: SetupSummary[] }) {
  const { current, combo, lastLap } = state;
  if (!combo || !current) {
    return <div className="empty">{state.connected ? 'Waiting for the car to load…' : 'Waiting for iRacing…'}</div>;
  }

  const blocked = notRecordingReason(current.trackWetness, current.compoundName);
  const row = rows.find((r) => r.setupId === current.id && r.compound === current.compound);
  const setup = combo.setups.find((s) => s.id === current.id);
  const previous = combo.setups[combo.setups.length - 1];
  const last = lastLap && lastLap.setupId === current.id ? lastLap.lap : null;
  const lastInfo = last && row?.laps.find((l) => l.lap === last || (l.stintId === lastLap!.stintId && l.lap.at === last.at));
  const delta = last && row?.best ? last.time - row.best : null;

  return (
    <div className="compact-body">
      <div className="compact-setup">
        <span className="badge">{setup?.label ?? 'NEW'}</span>
        <span className="name">{setup?.name ?? (current.fileName || 'Unnamed setup')}</span>
        {current.compoundName && <span className="tag">{current.compoundName}</span>}
        {blocked && (
          <span className="tag wet" title={`${blocked}. Lap times are only recorded on a fully dry track with dry tyres.`}>
            {blocked.startsWith('Track') ? 'Track not dry' : 'Wet tyres'} · not recording
          </span>
        )}
        {current.pending && (
          <span className="muted">
            new setup
            {previous ? ` · ${diffSetups(previous.params, current.params).length} changes vs ${previous.label}` : ''} · saved after
            first lap
          </span>
        )}
      </div>
      <div className="compact-stats">
        <div>
          <small>Last</small>
          <b className={lastInfo && !lastInfo.counted ? 'struck' : ''}>{formatLapTime(last?.time)}</b>
          <em className={delta !== null && delta <= 0 ? 'good' : ''}>
            {lastInfo && !lastInfo.counted ? lastInfo.reason : delta !== null ? formatDelta(delta) : ''}
          </em>
        </div>
        <div>
          <small>Best</small>
          <b>{formatLapTime(row?.best)}</b>
        </div>
        <div>
          <small>Average</small>
          <b className={row?.lowConfidence ? 'dim' : ''}>{formatLapTime(row?.average)}</b>
        </div>
        <div>
          <small>Laps</small>
          <b>{row?.counted ?? 0}</b>
        </div>
      </div>
    </div>
  );
}
