import type { Event } from '@kine/schema';
import type { Draft } from '../types';

/** Merge an event's patch into entity `event.entityId` of slice `name` (new object only for that id). */
export function mergePatch(draft: Draft, name: string, event: Event): void {
  const map = draft[name];
  if (!map) return;
  const prev = map[event.entityId];
  map[event.entityId] = { ...(prev as object | undefined), ...(event.data as object | undefined) };
}

export function removeEntity(draft: Draft, name: string, event: Event): void {
  const map = draft[name];
  if (map) delete map[event.entityId];
}
