// Transform handles (E6-T04, A-E6-10): the selected element's box, four corner handles and a rotate handle over the preview stage.
// Pointer only (`aria-hidden`); the keyboard path is the Properties "Transform" group. Behaviour from opencut-classic (pinned cf5e79e9) preview/components/transform-handles.tsx and preview/controllers/transform-handle-controller.ts; the UI is rebuilt.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { identityTransform, type EditorElement, type EditorTransform } from '@kine/schema';
import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { Stage } from '../render/geometry';
import { updateElementCommand } from '../overlays/update';
import { useEditor } from '../store/context';
import type { Bounds } from './transform/bounds';
import { screenToStage, type Point } from './transform/coords';
import { dragMove, dragRotate, dragScale } from './transform/handles';
import styles from './TransformHandles.module.css';

type Kind = 'move' | 'scale' | 'rotate';
const LABEL: Record<Kind, string> = { move: 'Move', scale: 'Scale', rotate: 'Rotate' };

interface Drag {
  kind: Kind;
  pointerId: number;
  start: Point;
  transform: EditorTransform;
  origin: Point;
  latest: EditorTransform;
  moved: boolean;
}

interface Props {
  /** The element with the live transform applied. */
  element: EditorElement;
  bounds: Bounds;
  stage: Stage;
  /** The positioned stage element the layer fills. */
  stageRef: RefObject<HTMLElement | null>;
  /** The live transform while a drag runs, null when it ends. */
  onTransient(id: string, transform: EditorTransform | null): void;
  /** Set for a moment after a drag so the stage ignores the click that follows. */
  suppressClick: RefObject<boolean>;
}

export default function TransformHandles({ element, bounds, stage, stageRef, onTransient, suppressClick }: Props) {
  const execute = useEditor((s) => s.execute);
  const drag = useRef<Drag | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const elementRef = useRef(element);
  elementRef.current = element;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  useEffect(() => () => cancel.current?.(), []);

  const point = (e: { clientX: number; clientY: number }): Point => {
    const r = stageRef.current?.getBoundingClientRect();
    return r === undefined ? { x: 0, y: 0 } : screenToStage({ x: e.clientX, y: e.clientY }, r, stage);
  };

  const begin = (kind: Kind) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const transform = ('transform' in elementRef.current ? elementRef.current.transform : undefined) ?? identityTransform();
    const d: Drag = { kind, pointerId: e.pointerId, start: point(e), transform, origin: boundsRef.current.origin, latest: transform, moved: false };
    drag.current = d;
    // Escape cancels the drag and nothing else: it runs before the editor's own Escape (deselect).
    const onKey = (k: KeyboardEvent) => {
      if (k.key !== 'Escape') return;
      k.stopImmediatePropagation();
      k.preventDefault();
      end(false);
    };
    window.addEventListener('keydown', onKey, true);
    const end = (commit: boolean) => {
      window.removeEventListener('keydown', onKey, true);
      cancel.current = null;
      const cur = drag.current;
      drag.current = null;
      if (target.hasPointerCapture(d.pointerId)) target.releasePointerCapture(d.pointerId);
      if (cur === null) return;
      onTransient(elementRef.current.id, null);
      if (commit && cur.moved) execute(updateElementCommand(elementRef.current.id, { transform: cur.latest }, LABEL[cur.kind]));
      // The click that follows a drag (committed or cancelled) must not reselect.
      if (cur.moved) {
        suppressClick.current = true;
        window.addEventListener('pointerup', () => setTimeout(() => { suppressClick.current = false; }, 0), { once: true });
      }
    };
    cancel.current = () => end(false);
    target.onpointerup = () => end(true);
    target.onpointercancel = () => end(false);
  };

  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (d === null || d.pointerId !== e.pointerId) return;
    const p = point(e);
    const next =
      d.kind === 'move' ? dragMove(d.transform, { x: p.x - d.start.x, y: p.y - d.start.y }, stage)
      : d.kind === 'scale' ? dragScale(d.transform, d.origin, d.start, p)
      : dragRotate(d.transform, d.origin, d.start, p, e.shiftKey);
    d.moved = true;
    d.latest = next;
    onTransient(elementRef.current.id, next);
  };

  const box: CSSProperties = {
    left: `${((bounds.cx - bounds.width / 2) / stage.width) * 100}%`,
    top: `${((bounds.cy - bounds.height / 2) / stage.height) * 100}%`,
    width: `${(bounds.width / stage.width) * 100}%`,
    height: `${(bounds.height / stage.height) * 100}%`,
    rotate: `${bounds.rotation}deg`,
  };
  return (
    <div className={styles.layer} aria-hidden="true" data-testid="transform-handles">
      <div className={styles.box} style={box} data-handle="move" onPointerDown={begin('move')} onPointerMove={move}>
        <div className={styles.stem} />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${styles.handle} ${styles.corner}`} data-corner={i} data-handle="scale" onPointerDown={begin('scale')} onPointerMove={move} />
        ))}
        <div className={`${styles.handle} ${styles.rotate}`} data-handle="rotate" onPointerDown={begin('rotate')} onPointerMove={move} />
      </div>
    </div>
  );
}
