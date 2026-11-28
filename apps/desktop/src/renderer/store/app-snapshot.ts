import type { KineClient } from '@kine/schema/client';
import type { AppSnapshot } from '@kine/schema';
import type { StoreApi } from 'zustand/vanilla';
import { applyFrame, applyReset } from './apply-frame';
import type { KineState, Screen } from './types';

export const THIN_PATH_FLAG = 'thinPath';

/** Q-1-37: first run (onboarding never completed) -> onboarding, else home. */
export function screenFor(settings: AppSnapshot['settings']): Screen {
  return settings['onboarding.completedAt'] == null ? 'onboarding' : 'home';
}

/** Q-1-27: effective flags arrive merged in `settings['dev.flags']`. */
export function flagOn(state: KineState, flag: string): boolean {
  return state.app.settings?.['dev.flags'][flag] === true;
}

export async function loadAppSnapshot(client: KineClient, store: StoreApi<KineState>): Promise<AppSnapshot> {
  const snap = await client.query('app.snapshot', {});
  const s = store.getState();
  store.setState({
    app: {
      ...s.app,
      loaded: true,
      settings: snap.settings,
      providers: snap.providers,
      llm: snap.llm,
      connectivity: snap.connectivity,
    },
    streams: { ...s.streams, app: snap.lastSeq },
    ui: { ...s.ui, screen: screenFor(snap.settings) },
  });
  return snap;
}

/** Load the app snapshot, subscribe `app` from its lastSeq; on stream.reset re-snapshot and resubscribe. */
export function connectStore(client: KineClient, store: StoreApi<KineState>): { ready: Promise<void>; dispose: () => void } {
  let unsub: (() => void) | null = null;
  let disposed = false;
  const start = async (): Promise<void> => {
    const snap = await loadAppSnapshot(client, store);
    if (disposed) return;
    unsub = client.subscribe(
      'app',
      snap.lastSeq,
      (f) => applyFrame(store, f),
      () => {
        unsub?.();
        unsub = null;
        applyReset(store, 'app');
        void start();
      },
    );
  };
  return {
    ready: start(),
    dispose: () => {
      disposed = true;
      unsub?.();
    },
  };
}
