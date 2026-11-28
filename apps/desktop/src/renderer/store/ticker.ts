import { createStore } from 'zustand/vanilla';

/** Shared 1 s ticker (13 §7): one interval, runs only while something is subscribed. */
export const tickerStore = createStore<{ now: number }>(() => ({ now: Date.now() }));

let handle: ReturnType<typeof setInterval> | null = null;
let listeners = 0;

export function subscribeTicker(cb: (now: number) => void): () => void {
  const unsub = tickerStore.subscribe((s) => cb(s.now));
  listeners++;
  if (handle === null) {
    tickerStore.setState({ now: Date.now() });
    handle = setInterval(() => tickerStore.setState({ now: Date.now() }), 1000);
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
