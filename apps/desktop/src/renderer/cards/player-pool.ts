// Canvas video player pool (13 §9): at most 4 `<video>` players at once; acquiring a slot beyond the cap evicts the least
// recently used player, whose owner unmounts it. The pool only does bookkeeping; the card renders (or drops) the element.

export const MAX_PLAYERS = 4;

export interface PlayerPool {
  /** Claims a slot for `id` (or refreshes it, making it the most recent). `onEvict` runs when the slot is taken away. */
  acquire(id: string, onEvict: () => void): void;
  /** Gives the slot back (the pointer left, or the card unmounted). Unknown ids are ignored. */
  release(id: string): void;
  /** Ids holding a slot, least recently used first. */
  active(): string[];
}

export function createPlayerPool(max: number = MAX_PLAYERS): PlayerPool {
  // A Map keeps insertion order: the first key is the least recently used.
  const slots = new Map<string, () => void>();
  return {
    acquire(id, onEvict) {
      slots.delete(id);
      while (slots.size >= max) {
        const oldest = slots.entries().next().value as [string, () => void];
        slots.delete(oldest[0]);
        oldest[1]();
      }
      slots.set(id, onEvict);
    },
    release(id) {
      slots.delete(id);
    },
    active: () => [...slots.keys()],
  };
}

/** The renderer's one pool. */
export const playerPool: PlayerPool = createPlayerPool();
