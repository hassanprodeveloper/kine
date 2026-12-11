// Keyframe lane (E7-T04b, A-E7-9, A-E7-10): one diamond per key time on the selected clip, the keys of all paths merged per frame.
// Pointer drag after opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/keyframe-drag-controller.ts and the markers of components/editor/panels/timeline/components/timeline-element.tsx.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { formatTimecode, ticksPerFrame, type EditorElement } from '@kine/schema';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { deleteKeyframes, moveKeyframe, type KeyframeRef } from '../animation/commands';
import { getElementKeyframes } from '../animation/keyframe-query';
import type { AnimatableElement } from '../animation/resolve';
import { batchCommand } from '../commands/manager';
import { useEditor, useEditorStore } from '../store/context';
import { dragKeyframeTime, KEYFRAME_DRAG_THRESHOLD_PX } from './keyframe-drag';
import styles from './Timeline.module.css';

/** Diamond box, px (--spacing-4). */
const BOX_PX = 16;
/** The inset from the clip edge, px (--spacing-1). */
const INSET_PX = 4;

interface Group {
  time: number;
  refs: KeyframeRef[];
  paths: string[];
}

function groupKeys(element: EditorElement): Group[] {
  const byTime = new Map<number, Group>();
  for (const k of getElementKeyframes((element as unknown as AnimatableElement).animations)) {
    const g = byTime.get(k.time) ?? { time: k.time, refs: [], paths: [] };
    g.refs.push({ elementId: element.id, path: k.propertyPath, keyId: k.id });
    g.paths.push(k.propertyPath);
    byTime.set(k.time, g);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

const same = (a: KeyframeRef, b: KeyframeRef) => a.path === b.path && a.keyId === b.keyId && a.elementId === b.elementId;

export function Keyframes({ element, width }: { element: EditorElement; width: number }) {
  const store = useEditorStore();
  const fps = useEditor((s) => s.fps);
  const selectedKeys = useEditor((s) => s.selectedKeyframes);
  const groups = groupKeys(element);
  if (groups.length === 0) return null;
  const pxPerTick = element.duration > 0 ? width / element.duration : 0;
  return (
    <div className={styles.keyframes}>
      {groups.map((g) => (
        <Diamond key={g.refs.map((r) => r.keyId).sort().join()} group={g} element={element} fps={fps} pxPerTick={pxPerTick} width={width} selected={g.refs.every((r) => selectedKeys.some((s) => same(s, r)))} first={groups[0]!.time} last={groups[groups.length - 1]!.time} store={store} />
      ))}
    </div>
  );
}

type Store = ReturnType<typeof useEditorStore>;

interface DiamondProps {
  group: Group;
  element: EditorElement;
  fps: 24 | 25 | 30;
  pxPerTick: number;
  width: number;
  selected: boolean;
  first: number;
  last: number;
  store: Store;
}

/** The refs a gesture on this diamond acts on: the selection when it holds this diamond, else the diamond's own keys. */
function actingRefs(store: Store, g: Group): KeyframeRef[] {
  const sel = store.getState().selectedKeyframes;
  return g.refs.every((r) => sel.some((s) => same(s, r))) ? sel : g.refs;
}

/** Moves `refs` by `delta` ticks as one history entry; the whole set stays inside the element, later keys go first when moving right. */
function moveRefs(store: Store, element: EditorElement, refs: readonly KeyframeRef[], delta: number): void {
  const live = element as unknown as AnimatableElement;
  const timed = refs.flatMap((r) => {
    const k = live.animations?.[r.path]?.keys.find((x) => x.id === r.keyId);
    return k === undefined ? [] : [{ r, time: k.time }];
  });
  if (timed.length === 0 || delta === 0) return;
  const lo = Math.min(...timed.map((t) => t.time));
  const hi = Math.max(...timed.map((t) => t.time));
  const d = Math.min(element.duration - hi, Math.max(-lo, delta));
  if (d === 0) return;
  timed.sort((a, b) => (d > 0 ? b.time - a.time : a.time - b.time));
  const cmds = timed.map((t) => moveKeyframe(t.r.elementId, t.r.path, t.r.keyId, t.time + d));
  store.getState().execute(cmds.length === 1 ? cmds[0]! : batchCommand(cmds, 'Move keyframes'));
}

function Diamond({ group, element, fps, pxPerTick, width, selected, first, last, store }: DiamondProps) {
  const session = useRef<{ x: number; dragging: boolean; refs: KeyframeRef[] } | null>(null);
  const [dragTime, setDragTime] = useState<number | null>(null);
  const time = dragTime ?? group.time;
  const x = Math.min(Math.max(time * pxPerTick - BOX_PX / 2, INSET_PX), Math.max(INSET_PX, width - BOX_PX - INSET_PX));
  const name = `Keyframe ${formatTimecode(group.time, fps)}`;
  const seekTo = (t: number) => store.getState().seek(element.startTime + t);

  const choose = (toggle: boolean) => {
    store.getState().selectKeyframes(group.refs, toggle ? 'toggle' : 'replace');
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation(); // the clip's own press starts a clip drag
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.focus();
    choose(e.shiftKey);
    session.current = { x: e.clientX, dragging: false, refs: actingRefs(store, { ...group, refs: group.refs }) };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = session.current;
    if (s === null) return;
    const dx = e.clientX - s.x;
    if (!s.dragging && Math.abs(dx) < KEYFRAME_DRAG_THRESHOLD_PX) return;
    s.dragging = true;
    const playhead = store.getState().snapping ? store.getState().currentTime - element.startTime : null;
    setDragTime(dragKeyframeTime({ startTime: group.time, deltaPx: dx, pxPerTick, fps, duration: element.duration, playhead }));
  };
  const onPointerUp = () => {
    const s = session.current;
    session.current = null;
    if (s === null) return;
    if (s.dragging && dragTime !== null) moveRefs(store, element, s.refs, dragTime - group.time);
    else seekTo(group.time);
    setDragTime(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const frame = ticksPerFrame(fps);
    if (e.key === 'Enter' || e.key === ' ') {
      handled();
      choose(e.shiftKey);
      seekTo(group.time);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      handled();
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const refs = actingRefs(store, group);
      if (refs === group.refs) store.getState().selectKeyframes(group.refs);
      moveRefs(store, element, refs, (e.key === 'ArrowLeft' ? -1 : 1) * frame * (e.shiftKey ? 10 : 1));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      handled();
      const refs = actingRefs(store, group);
      e.currentTarget.closest<HTMLElement>('[data-clip-id]')?.focus();
      store.getState().selectKeyframes([]);
      store.getState().execute(deleteKeyframes(refs));
    } else if (e.key === 'Home') {
      handled();
      seekTo(first);
    } else if (e.key === 'End') {
      handled();
      seekTo(last);
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={name}
      title={group.paths.join(', ')}
      data-keyframe-time={group.time}
      data-dragging={dragTime === null ? undefined : ''}
      className={styles.keyframe}
      style={{ left: x }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { session.current = null; setDragTime(null); }}
      onKeyDown={onKeyDown}
    />
  );
}
