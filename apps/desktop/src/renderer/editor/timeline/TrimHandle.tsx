// Trim handle (E3-T03b, A-E3-11): an 8 px separator inside a clip edge. A pointer drag runs a resize session; ←/→ trim one frame, ⇧←/→ ten.
import type { KeyboardEvent } from 'react';
import type { ResizeInteraction } from './resize-interaction';
import styles from './Timeline.module.css';

export interface TrimHandleProps {
  id: string;
  name: string;
  side: 'left' | 'right';
  /** The edge time in ticks. */
  edge: number;
  resize: ResizeInteraction;
  /** Keyboard trim: the edge moves by `frames` frames (positive is right). */
  onNudge(side: 'left' | 'right', frames: number): void;
}

export function TrimHandle({ id, name, side, edge, resize, onNudge }: TrimHandleProps) {
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    onNudge(side, (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1));
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      aria-label={`${side === 'left' ? 'Trim start' : 'Trim end'} of ${name}`}
      aria-valuenow={edge}
      data-side={side}
      className={styles.handle}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        resize.down(e.clientX, id, side === 'left' ? 'left' : 'right');
      }}
      onPointerMove={(e) => resize.move(e.clientX)}
      onPointerUp={() => resize.up()}
      onPointerCancel={() => resize.cancel()}
      onKeyDown={key}
    />
  );
}
