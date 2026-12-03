import { isVolatileEventType, type AppSettings, type AppUpdateAvailableEvent } from '@kine/schema';
import type { StoreApi } from 'zustand/vanilla';
import { entitySlices, handlersByType } from './entities/_registry';
import type { AppSlice, Draft, FrameLike, KineState } from './types';

export function initialEntities(): KineState['entities'] {
  const out: KineState['entities'] = {};
  for (const s of entitySlices) out[s.name] = s.initial;
  return out;
}

export function initialApp(): AppSlice {
  return { loaded: false, settings: null, providers: [], llm: null, usage: null, connectivity: null, providerStates: {} };
}

/**
 * Fold every event of a frame into one working copy and commit with a single `setState` (13 §7).
 * Only the slices the frame touches are cloned, and only touched ids get new objects.
 */
export function applyFrame(store: StoreApi<KineState>, frame: FrameLike): void {
  const state = store.getState();
  const draft: Draft = {};
  let progress: Record<string, unknown> | null = null;
  let app: AppSlice | null = null;

  for (const ev of frame.events) {
    if (isVolatileEventType(ev.type)) {
      progress ??= { ...state.progress };
      progress[`${ev.type}:${ev.entityId}`] = ev.data;
      continue;
    }
    if (frame.stream === 'app') {
      if (ev.type === 'llm.status') {
        app = { ...(app ?? state.app), llm: ev.data as AppSlice['llm'] };
      } else if (ev.type === 'llm.usageLimits') {
        app = { ...(app ?? state.app), usage: ev.data as AppSlice['usage'] };
      } else if (ev.type === 'settings.updated') {
        // `changes` holds each changed key's whole new value (Q-1-95). Before the snapshot there is nothing to patch.
        const cur: AppSlice = app ?? state.app;
        if (cur.settings !== null) app = { ...cur, settings: { ...cur.settings, ...(ev.data as { changes: Partial<AppSettings> }).changes } };
      } else if (ev.type === 'app.updateAvailable') {
        app = { ...(app ?? state.app), updateAvailable: ev.data as AppUpdateAvailableEvent };
      } else if (ev.type === 'provider.status') {
        const d = ev.data as { provider: string; state: 'ok' | 'paused'; reason?: string | null };
        const cur: AppSlice = app ?? state.app;
        app = { ...cur, providerStates: { ...cur.providerStates, [d.provider]: { state: d.state, reason: d.reason ?? null } } };
      }
      continue;
    }
    for (const slice of handlersByType.get(ev.type) ?? []) {
      draft[slice.name] ??= { ...state.entities[slice.name] };
      slice.handlers[ev.type]?.(draft, ev);
    }
  }

  const streams = frame.toSeq > 0 ? { ...state.streams, [frame.stream]: frame.toSeq } : state.streams;
  store.setState({
    entities: Object.keys(draft).length > 0 ? { ...state.entities, ...draft } : state.entities,
    streams,
    ...(progress ? { progress } : {}),
    ...(app ? { app } : {}),
  });
}

/** `stream.reset`: drop what that stream owned; the caller re-snapshots (03 §5). */
export function applyReset(store: StoreApi<KineState>, stream: string): void {
  const state = store.getState();
  const streams = { ...state.streams };
  delete streams[stream];
  if (stream === 'app') {
    store.setState({ streams, app: { ...initialApp() } });
    return;
  }
  store.setState({ streams, entities: initialEntities(), loaded: { scenes: [] }, progress: {} });
}
