// M4 (behavior-and-motion.md; CanvasSurface.md "drop shadow-node"): no per-node drop shadows while the canvas pans
// or zooms. While the viewport moves the canvas element carries `.moving`, which sets `--shadow-node: none` for
// everything under it. The class is toggled on the DOM directly: a pan never re-renders React.
import { useCallback, useRef } from 'react';
import styles from './moving.module.css';

export const MOVING_CLASS = styles['moving'] ?? 'moving';

export function useMovingFlag<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const onMoveStart = useCallback(() => ref.current?.classList.add(MOVING_CLASS), []);
  const onMoveEnd = useCallback(() => ref.current?.classList.remove(MOVING_CLASS), []);
  return { ref, onMoveStart, onMoveEnd };
}
