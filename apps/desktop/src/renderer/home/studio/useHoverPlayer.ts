// H10 on Home: a ready video card plays a muted proxy after the pointer rests on it; the slot comes from the shared
// player pool (cap 4, least recently used loses its player). Leaving, or the card stopping being playable, stops it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createHoverProxy, type HoverProxy } from '../../cards/GenerationCard';

export interface HoverPlayer {
  playing: boolean;
  onEnter(): void;
  onLeave(): void;
}

export function useHoverPlayer(id: string, playable: boolean): HoverPlayer {
  const [playing, setPlaying] = useState(false);
  const proxy = useRef<HoverProxy | null>(null);
  if (proxy.current === null || proxy.current.cardId !== id) proxy.current = createHoverProxy(id, setPlaying);
  useEffect(() => {
    const p = proxy.current;
    return () => p?.leave();
  }, [id]);
  useEffect(() => {
    if (!playable) proxy.current?.leave();
  }, [playable]);
  const onEnter = useCallback(() => proxy.current?.enter(playable), [playable]);
  const onLeave = useCallback(() => proxy.current?.leave(), []);
  return { playing: playing && playable, onEnter, onLeave };
}
