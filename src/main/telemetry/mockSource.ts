import { Sim, mockSession, type SimEvent } from '../../core/sim';
import type { TelemetryHandlers, TelemetrySource } from './source';

/** A practice session with three setups, a tyre change, a few spoiled laps and rain at the end. */
function script(): SimEvent[] {
  const sim = new Sim()
    .session(mockSession())
    .garage()
    .enterCar()
    .outLap(78)
    .laps(61.9, 60.84, 60.61, 60.72)
    .lap({ time: 60.4, offTrack: true })
    .lap(64.3)
    .laps(60.55, 60.68)
    .pitIn()
    .garage(4)
    .session(mockSession({ frontPressure: 200, rearPressure: 203, hotPressure: 224, tread: 96, updateCount: 2 }))
    .enterCar()
    .outLap(78)
    .laps(61.2, 60.31, 60.22)
    .lap({ time: 61.4, incident: true })
    .laps(60.18, 60.35, 60.27)
    .pitIn()
    .garage(4)
    .session(
      mockSession({ frontPressure: 200, rearPressure: 203, frontCamber: -3.1, rearArb: 'Soft', updateCount: 3 }),
    )
    .enterCar()
    .outLap(78)
    .laps(61.5, 60.52, 60.47)
    .pitIn()
    .changeTyres()
    .outLap(80)
    .laps(61.3, 60.49, 60.58, 60.44)
    // Rain arrives mid-stint: these laps are ignored.
    .wetness(3)
    .laps(62.9, 63.2);
  return sim.events;
}

/** Plays the scripted session faster than real time, then loops lap by lap forever. */
export class MockSource implements TelemetrySource {
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly speed = 40) {}

  start(handlers: TelemetryHandlers): void {
    const events = script();
    let i = 0;
    handlers.onConnect();
    // Ticks are 0.1 s apart in sim time; deliver a batch of them per timer tick.
    const perBatch = Math.max(1, Math.round(this.speed / 2));
    this.timer = setInterval(() => {
      for (let n = 0; n < perBatch && i < events.length; n++, i++) {
        const e = events[i];
        if ('session' in e) handlers.onSession(e.session);
        else handlers.onTick(e.tick);
      }
      if (i >= events.length && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }, 50);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
