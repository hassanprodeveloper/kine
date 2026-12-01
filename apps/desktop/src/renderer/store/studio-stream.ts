// Studio stream to the renderer (H9): the hub coalesces `studio.updated` to one event per submission per ~250 ms frame,
// `applyFrame` commits the frame once, and a card reads only its own submission, so only the affected card re-renders.
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { kineStore } from './index';
import type { KineState } from './types';

export const selectStudioCard = (id: string) => (s: KineState): unknown => s.entities['studio']?.[id];

/** The submission's live fields; re-renders only when this submission changes. */
export function useStudioCard(id: string): unknown {
  return useStore(kineStore, selectStudioCard(id));
}

/** Calls `onChange` only when submission `id` changes; returns the unsubscribe. */
export function watchStudioCard(store: StoreApi<KineState>, id: string, onChange: (card: unknown) => void): () => void {
  const select = selectStudioCard(id);
  let prev = select(store.getState());
  return store.subscribe((s) => {
    const next = select(s);
    if (next === prev) return;
    prev = next;
    onChange(next);
  });
}
