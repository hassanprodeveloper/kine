import { createStore } from 'zustand/vanilla';

/** Shared 1 s ticker (13 §7): one interval, runs only while something is subscribed. */
/** A fixed clock for fixtures (`LiveSeed.clock`); null reads `Date.now()`. */
let fixedNow: number | null = null;
export function setTickerClock(now: number | null): void {
  fixedNow = now;
  tickerStore.setState({ now: tickerNow() });
}
/** The ticker's current time: the fixed clock when one is installed, else `Date.now()`. */
export function tickerNow(): number {
  return fixedNow ?? Date.now();
}

export const tickerStore = createStore<{ now: number }>(() => ({ now: tickerNow() }));

let handle: ReturnType<typeof setInterval> | null = null;
let listeners = 0;

export function subscribeTicker(cb: (now: number) => void): () => void {
  const unsub = tickerStore.subscribe((s) => cb(s.now));
  listeners++;
  if (handle === null) {
    tickerStore.setState({ now: tickerNow() });
    handle = setInterval(() => tickerStore.setState({ now: tickerNow() }), 1000);
  }
  return () => {
    unsub();
    listeners--;
    if (listeners === 0 && handle !== null) {
      clearInterval(handle);
      handle = null;
    }
  };
}
