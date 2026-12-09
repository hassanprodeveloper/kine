// Clip block (E1-T03): name in kit Text plus a filmstrip. Rebuilt from upstream timeline-element.
// A div with role="button" and Enter/Space handling, not the kit ToggleButton: the kit button is a fixed-size control face, a clip is an absolutely positioned block of arbitrary width.
import type { EditorElement } from '@kine/schema';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Text } from '../../ui/kit';
import { loadThumbnails } from '../media/thumbnails';
import { posterUrl } from '../media/url';
import styles from './Timeline.module.css';
import { TRACK_HEIGHT_PX } from './layout';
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
  onSelect(id: string): void;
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

export function TimelineClip({ element, projectId, left, width, scene, selected, onSelect }: TimelineClipProps) {
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(element.id);
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={scene === null ? element.name : `${element.name}, ${scene}`}
      className={styles.clip}
      style={{ left, width }}
      onClick={() => onSelect(element.id)}
      onKeyDown={key}
    >
      <Text className={styles.clipName}>{element.name}</Text>
      <Filmstrip element={element} projectId={projectId} width={width} />
    </div>
  );
}
