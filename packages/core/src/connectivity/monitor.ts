// Connectivity monitor (09 §1-§2, H15): derives device / per-target state from net hints and probes, pauses the tracker
// with reason `offline` and resumes it once connectivity has been stable for 5 s. Pure: every effect is injected.
import type { ConnectivityChangedEvent } from '@kine/schema';
import type { Timers } from '../host/ports';

type TargetState = ConnectivityChangedEvent['targets'][string];
type Device = ConnectivityChangedEvent['device'];

export interface ConnectivityDeps {
  timers: Timers;
  /** Targets worth probing now (only providers with a saved key, or the CLI). */
  targets(): string[];
  /** `net.isOnline()` forwarded by main: false is strong, true inconclusive. */
  isOnline(): boolean;
  /** HEAD probe; any HTTP response is reachable, a network failure or the 5 s timeout is false. */
  probe(target: string): Promise<boolean>;
  tracker: { pause(reason: 'offline'): void; resume(): void };
  /** Jobs held by the offline pause, for the banner count. */
  pausedCount?(): number;
  emit(e: ConnectivityChangedEvent): void;
}

export interface ConnectivityMonitor {
  /** A request failed with `network_unreachable` / `timeout`: that target becomes suspect and is re-probed. */
  hint(target: string): void;
  /** The main-process 5 s poll or an online/offline change: re-reads `isOnline()`. */
  netChanged(): void;
  /** `powerMonitor` resume: re-probe every target. */
  reprobe(): void;
  state(): ConnectivityChangedEvent;
  stop(): void;
}

const STABLE_MS = 5000;
const SUSPECT_PROBES = [2000, 5000];
const RECOVER_PROBES = [2500, 5000];
const FAST_MS = 5000;
const SLOW_MS = 15000;
const FAST_WINDOW_MS = 60000;

export function createConnectivityMonitor(deps: ConnectivityDeps): ConnectivityMonitor {
  const states = new Map<string, TargetState>();
  const timers = new Map<string, unknown>();
  let device: Device = 'online';
  let stableTimer: unknown;
  let stopped = false;
  let pausedTracker = false;
  let netOnline = deps.isOnline();
  let last = '';

  const snapshot = (): ConnectivityChangedEvent => ({
    device,
    targets: Object.fromEntries(deps.targets().map((t) => [t, states.get(t) ?? 'reachable'])),
    paused: device === 'online' ? 0 : (deps.pausedCount?.() ?? 0),
  });

  function publish(): void {
    const s = snapshot();
    const key = JSON.stringify(s);
    if (key === last) return;
    last = key;
    deps.emit(s);
  }

  function allUnreachable(): boolean {
    const ts = deps.targets();
    return ts.length > 0 && ts.every((t) => states.get(t) === 'unreachable');
  }

  function evaluate(): void {
    if (stopped) return;
    const offline = !netOnline || allUnreachable();
    if (offline) {
      deps.timers.clearTimeout(stableTimer);
      stableTimer = undefined;
      device = 'offline';
      if (!pausedTracker) {
        pausedTracker = true;
        deps.tracker.pause('offline');
      }
    } else if (device === 'offline') {
      device = 'recovering';
      stableTimer = deps.timers.setTimeout(() => {
        stableTimer = undefined;
        if (device === 'recovering') {
          device = 'online';
          pausedTracker = false;
          deps.tracker.resume();
          publish();
        }
      }, STABLE_MS);
    }
    publish();
  }

  function later(target: string, ms: number, fn: () => void): void {
    deps.timers.clearTimeout(timers.get(target));
    timers.set(target, deps.timers.setTimeout(fn, ms));
  }

  function set(target: string, s: TargetState): void {
    states.set(target, s);
    evaluate();
  }

  /** Runs `delays` probes in sequence; `onAll` when every probe passed, `onFail` at the first failure. */
  function sequence(target: string, delays: number[], okAll: () => void, fail: () => void, i = 0, prev = 0): void {
    later(target, delays[i]! - prev, () => {
      void deps.probe(target).then((ok) => {
        if (stopped) return;
        if (!ok) return fail();
        if (i + 1 < delays.length) sequence(target, delays, okAll, fail, i + 1, delays[i]!);
        else okAll();
      });
    });
  }

  function suspect(target: string): void {
    if (states.get(target) === 'unreachable' || states.get(target) === 'suspect') return;
    set(target, 'suspect');
    // Reachable again at the first ok probe (+2 s or +5 s); unreachable only when both fail.
    later(target, SUSPECT_PROBES[0]!, () => {
      void deps.probe(target).then((ok) => {
        if (stopped) return;
        if (ok) return set(target, 'reachable');
        later(target, SUSPECT_PROBES[1]! - SUSPECT_PROBES[0]!, () => {
          void deps.probe(target).then((ok2) => {
            if (stopped) return;
            if (ok2) set(target, 'reachable');
            else {
              set(target, 'unreachable');
              unreachableLoop(target, 0);
            }
          });
        });
      });
    });
  }

  function unreachableLoop(target: string, elapsed: number): void {
    const wait = elapsed < FAST_WINDOW_MS ? FAST_MS : SLOW_MS;
    later(target, wait, () => {
      void deps.probe(target).then((ok) => {
        if (stopped || states.get(target) !== 'unreachable') return;
        if (!ok) return unreachableLoop(target, elapsed + wait);
        set(target, 'recovering');
        sequence(
          target,
          RECOVER_PROBES,
          () => set(target, 'reachable'),
          () => {
            set(target, 'unreachable');
            unreachableLoop(target, 0);
          },
        );
      });
    });
  }

  return {
    hint(target) {
      if (!stopped) suspect(target);
    },
    netChanged() {
      netOnline = deps.isOnline();
      evaluate();
    },
    reprobe() {
      for (const t of deps.targets()) {
        if (states.get(t) === 'unreachable') continue;
        states.delete(t);
        suspect(t);
      }
    },
    state: snapshot,
    stop() {
      stopped = true;
      deps.timers.clearTimeout(stableTimer);
      for (const h of timers.values()) deps.timers.clearTimeout(h);
    },
  };
}
