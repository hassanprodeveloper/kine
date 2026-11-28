import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { applyFrame, applyReset, initialApp, initialEntities } from './apply-frame';
import type { KineState } from './types';

export { applyFrame, applyReset };
export { connectStore, loadAppSnapshot, flagOn, screenFor, THIN_PATH_FLAG } from './app-snapshot';
export type { KineState, Screen } from './types';

export function createKineStore(): StoreApi<KineState> {
  return createStore<KineState>(() => ({
    entities: initialEntities(),
    streams: {},
    loaded: { scenes: [] },
    ui: { screen: 'home', projectId: null, sceneId: null, overlayTakeId: null },
    app: initialApp(),
    progress: {},
  }));
}

export const kineStore = createKineStore();

/** Field selector over one entity: `useEntity('attempts', id, a => a?.state)`. */
export function useEntity<T = unknown, R = T | undefined>(
  type: string,
  id: string,
  selector: (entity: T | undefined) => R = (e) => e as R,
): R {
  return useStore(kineStore, (s) => selector(s.entities[type]?.[id] as T | undefined));
}

export function useKine<R>(selector: (s: KineState) => R): R {
  return useStore(kineStore, selector);
}

/** Open-project navigation (Q-1-89, parent stub). The project stream itself is loaded by the canvas (1.19). */
export function openProject(projectId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId, sceneId: null, overlayTakeId: null } }));
}

export function closeProject(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, screen: 'home', projectId: null, sceneId: null, overlayTakeId: null } }));
}

/** Scene shots canvas navigation (13 §3, Q-1-116, parent stub): `openScene` shows `scene:<id>`, `closeScene` returns to root. */
export function openScene(sceneId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, sceneId } }));
}

export function closeScene(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, sceneId: null, overlayTakeId: null } }));
}

/** Detail overlay (13 §6, Q-1-119, parent stub): the shot card opens it for its current take; Esc closes. */
export function openOverlay(takeId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, overlayTakeId: takeId } }));
}

export function closeOverlay(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, overlayTakeId: null } }));
}
