import type { KineClient } from '@kine/schema/client';
import type { AppSnapshot } from '@kine/schema';
import type { StoreApi } from 'zustand/vanilla';
import { applyFrame, applyReset } from './apply-frame';
import type { KineState, Screen } from './types';

/** Q-1-37: first run (onboarding never completed) -> onboarding, else home. Skip for now (O3) keeps Home for the session (Q26). */
export function screenFor(settings: AppSnapshot['settings'], setupSkipped = false): Screen {
  return settings['onboarding.completedAt'] == null && !setupSkipped ? 'onboarding' : 'home';
}

export async function loadAppSnapshot(client: KineClient, store: StoreApi<KineState>): Promise<AppSnapshot> {
  const snap = await client.query('app.snapshot', {});
  // DL-81: the stored usage reading; a failed read leaves the item without numbers.
  const usage = await client.query('llm.usageLimits', {}).catch(() => null);
  const s = store.getState();
  store.setState({
    app: {
      ...s.app,
      loaded: true,
      settings: snap.settings,
      providers: snap.providers,
      llm: snap.llm,
      usage,
      connectivity: snap.connectivity,
    },
    streams: { ...s.streams, app: snap.lastSeq },
    ui: {
      ...s.ui,
      screen: screenFor(snap.settings, s.ui.setupSkipped),
      outlineCollapsed: snap.settings['ui.outlineCollapsed'],
      rightPanelCollapsed: snap.settings['ui.rightPanelCollapsed'],
      openTabs: snap.settings['ui.openTabs'],
    },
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
