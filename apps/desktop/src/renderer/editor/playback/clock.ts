// The playback clock (E1-T04). It follows the audio clock: `now` is AudioContext.currentTime in seconds.
// Upstream's timer-based clock (core/managers/playback-manager.ts) is replaced, not ported (ED/CONVENTIONS § Performance).
import { TICKS_PER_SECOND } from '@kine/schema';

export interface Clock {
  start(fromTicks: number): void;
  pause(): void;
  /** Ticks, unsnapped. */
  time(): number;
  seek(ticks: number): void;
  running(): boolean;
}

export function createClock(now: () => number): Clock {
  let base = 0;
  let anchor = 0;
  let on = false;
  return {
    start(fromTicks) {
      base = fromTicks;
      anchor = now();
      on = true;
    },
    pause() {
      if (on) base = base + (now() - anchor) * TICKS_PER_SECOND;
      on = false;
    },
    time: () => (on ? Math.round(base + (now() - anchor) * TICKS_PER_SECOND) : base),
    seek(ticks) {
      base = ticks;
      anchor = now();
    },
    running: () => on,
  };
}
