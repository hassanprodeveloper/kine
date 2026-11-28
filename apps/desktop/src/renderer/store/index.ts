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
    ui: { screen: 'home' },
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
