// DirtyFlusher (07 §4): in-memory dirty map `entityId -> patch` (last write wins per field), flushed every 250 ms
// only when dirty by one `apply` (the caller makes that one DB transaction = one frame). One timer, never per entity.
import type { Timers } from '../host/ports';

export const FLUSH_INTERVAL_MS = 250;

export interface DirtyFlusher<P extends object> {
  patch(entityId: string, patch: P): void;
  /** Applies everything now (synchronous) and cancels the pending timer. */
  flush(): void;
  pending(): number;
  /** Drops pending patches and the timer (project closed). */
  dispose(): void;
}

export function createDirtyFlusher<P extends object>(o: {
  timers: Timers;
  apply(batch: ReadonlyMap<string, P>): void;
  intervalMs?: number;
  onError?(e: unknown): void;
}): DirtyFlusher<P> {
  let dirty = new Map<string, P>();
  let timer: unknown;
  let armed = false;
  const arm = () => {
    if (armed) return;
    armed = true;
    timer = o.timers.setTimeout(() => {
      armed = false;
      flush();
    }, o.intervalMs ?? FLUSH_INTERVAL_MS);
  };
  const flush = () => {
    if (armed) {
      o.timers.clearTimeout(timer);
      armed = false;
    }
    if (dirty.size === 0) return;
    const batch = dirty;
    dirty = new Map();
    try {
      o.apply(batch);
    } catch (e) {
      // Keep the failed patches under anything newer, and try again next interval.
      for (const [id, p] of batch) dirty.set(id, { ...p, ...dirty.get(id) });
      o.onError?.(e);
      arm();
    }
  };
  return {
    patch(entityId, patch) {
      dirty.set(entityId, { ...dirty.get(entityId), ...patch });
      arm();
    },
    flush,
    pending: () => dirty.size,
    dispose() {
      dirty = new Map();
      if (armed) o.timers.clearTimeout(timer);
      armed = false;
    },
  };
}
