// Clip block (E1-T03): name in kit Text plus a filmstrip. Rebuilt from upstream timeline-element.
// A div with role="button" and Enter/Space handling, not the kit ToggleButton: the kit button is a fixed-size control face, a clip is an absolutely positioned block of arbitrary width.
import type { EditorElement } from '@kine/schema';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Text } from '../../ui/kit';
import type { ElementInteraction } from './element-interaction';
import type { ResizeInteraction } from './resize-interaction';
import { TrimHandle } from './TrimHandle';
import { loadThumbnails } from '../media/thumbnails';
import { posterUrl } from '../media/url';
import styles from './Timeline.module.css';
import { TRACK_HEIGHT_PX } from './layout';
import { clipFill } from './theme';
import { TICKS_PER_SECOND } from '@kine/schema';

/** Kine's clips are 16:9 frames; the strip crops to the slot (`object-fit: cover`). */
const SLOT_ASPECT = 16 / 9;
/** The filmstrip height: the track minus the name bar (--spacing-5) and the two border rows. */
const STRIP_HEIGHT_PX = TRACK_HEIGHT_PX - 20 - 2;

export interface TimelineClipProps {
  element: EditorElement;
  projectId: string;
  left: number;
  width: number;
  /** The scene label, or null. */
  scene: string | null;
  selected: boolean;
  /** Keyboard selection; the pointer goes through `interaction` (E3-T02b). */
  onSelect(id: string, mode: 'replace' | 'toggle'): void;
  interaction: ElementInteraction;
  /** The preview translate while this clip is dragged, in px. */
  drag: { x: number; y: number } | null;
  resize: ResizeInteraction;
  onNudgeEdge(side: 'left' | 'right', frames: number): void;
}

function Filmstrip({ element, projectId, width }: { element: EditorElement; projectId: string; width: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const assetId = 'assetId' in element ? element.assetId : null;
  const slotWidth = Math.round(STRIP_HEIGHT_PX * SLOT_ASPECT);
  const slots = Math.max(1, Math.ceil((width - 2) / slotWidth));
  const [urls, setUrls] = useState<string[] | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (el === null || typeof IntersectionObserver === 'undefined') return setVisible(true);
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Never decode off-screen clips (the poster covers them).
  useEffect(() => {
    if (!visible || assetId === null || element.type !== 'video') return;
    let live = true;
    void loadThumbnails({ projectId, assetId, durationSec: element.duration / TICKS_PER_SECOND, trimStartSec: element.trimStart / TICKS_PER_SECOND, slots, height: STRIP_HEIGHT_PX }).then((u) => live && setUrls(u));
    return () => {
      live = false;
    };
  }, [visible, projectId, assetId, element, slots]);

  const fallback = assetId === null ? null : posterUrl(projectId, assetId);
  const shown = urls !== null && urls.length === slots ? urls : null;
  return (
    <div ref={ref} className={styles.strip} aria-hidden>
      {fallback === null
        ? null
        : Array.from({ length: slots }, (_, i) => <img key={i} alt="" draggable={false} className={styles.frame} style={{ width: slotWidth }} src={shown?.[i] ?? fallback} />)}
    </div>
  );
}

export function TimelineClip({ element, projectId, left, width, scene, selected, onSelect, interaction, drag, resize, onNudgeEdge }: TimelineClipProps) {
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(element.id, e.key === 'Enter' && e.shiftKey ? 'toggle' : 'replace');
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={scene === null ? element.name : `${element.name}, ${scene}`}
      data-clip-id={element.id}
      data-start={element.startTime}
      data-duration={element.duration}
      data-dragging={drag === null ? undefined : ''}
      className={styles.clip}
      style={drag === null ? { left, width } : { left, width, transform: `translate(${drag.x}px, ${drag.y}px)` }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        interaction.down(e.clientX, e.clientY, element.id, { shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey });
      }}
      onPointerMove={(e) => interaction.move(e.clientX, e.clientY)}
      onPointerUp={() => interaction.up()}
      onPointerCancel={() => interaction.cancel()}
      onKeyDown={key}
    >
      <Text className={styles.clipName} style={clipFill(element.type) === null ? undefined : ({ '--clip-fill': clipFill(element.type) } as React.CSSProperties)}>{element.name}</Text>
      <Filmstrip element={element} projectId={projectId} width={width} />
      <TrimHandle id={element.id} name={element.name} side="left" edge={element.startTime} resize={resize} onNudge={onNudgeEdge} />
      <TrimHandle id={element.id} name={element.name} side="right" edge={element.startTime + element.duration} resize={resize} onNudge={onNudgeEdge} />
    </div>
  );
}
