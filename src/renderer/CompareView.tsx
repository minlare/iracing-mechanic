import { Fragment, useState } from 'react';
import { MIN_CONFIDENT_LAPS, formatDelta, formatLapTime, type SetupSummary } from '../core/stats';
import { notRecordingReason, type LiveState } from '../core/types';
import { SetupDetail } from './SetupDetail';

export function CompareView({ state, rows }: { state: LiveState; rows: SetupSummary[] }) {
  const { combo, current } = state;
  const [open, setOpen] = useState<string | null>(null);

  if (!combo) {
    return <div className="empty">{state.connected ? 'Waiting for the car to load…' : 'Waiting for iRacing…'}</div>;
  }
  const blocked = current ? notRecordingReason(current.trackWetness, current.compoundName) : null;
  if (rows.length === 0) {
    return (
      <div className="empty">
        {blocked
          ? `${blocked}: lap times are not being recorded.`
          : 'No laps on this car and track yet. Complete a lap and it shows up here.'}
      </div>
    );
  }

  const multiCompound = new Set(rows.map((r) => r.compound)).size > 1;

  return (
    <div className="compare">
      {blocked && <div className="notice wet">{blocked}: lap times are not being recorded.</div>}
      {current?.pending && (
        <div className="notice">New setup on the car. It is saved once you complete a lap on it.</div>
      )}
      <table>
        <thead>
          <tr>
            <th className="left">Setup</th>
            <th>Best</th>
            <th>Average</th>
            <th title="Gap to the fastest average on the same tyre compound">Δ avg</th>
            <th title="Laps counted / laps driven">Laps</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isCurrent = current?.id === row.setupId && current.compound === row.compound;
            // "Fastest" only means something when another setup ran on the same tyre compound.
            const hasPeers = rows.some((r) => r !== row && r.compound === row.compound);
            const fastest = hasPeers && row.averageDelta === 0 && !row.lowConfidence;
            return (
              <Fragment key={row.key}>
                <tr
                  className={`row ${isCurrent ? 'current' : ''} ${open === row.key ? 'open' : ''}`}
                  onClick={() => setOpen(open === row.key ? null : row.key)}
                >
                  <td className="left">
                    <span className="badge">{row.label}</span>
                    <span className="name">{row.name ?? combo.setups.find((s) => s.id === row.setupId)?.fileName}</span>
                    {multiCompound && row.compoundName && <span className="tag">{row.compoundName}</span>}
                    {isCurrent && <span className="tag live">on car</span>}
                  </td>
                  <td>
                    {formatLapTime(row.best)}
                    {row.bestDelta === 0 && row.best !== null && hasPeers && <span className="star" title="Fastest lap">★</span>}
                  </td>
                  <td
                    className={row.lowConfidence ? 'dim' : ''}
                    title={row.lowConfidence ? `Fewer than ${MIN_CONFIDENT_LAPS} clean laps: treat with caution` : undefined}
                  >
                    {formatLapTime(row.average)}
                  </td>
                  <td className={fastest ? 'good' : row.lowConfidence ? 'dim' : ''}>
                    {row.average === null || !hasPeers ? '–' : fastest ? 'fastest' : formatDelta(row.averageDelta)}
                  </td>
                  <td className={row.lowConfidence ? 'dim' : ''}>
                    {row.counted}
                    <span className="muted">/{row.total}</span>
                  </td>
                </tr>
                {open === row.key && (
                  <tr className="detail">
                    <td colSpan={5}>
                      <SetupDetail combo={combo} row={row} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
