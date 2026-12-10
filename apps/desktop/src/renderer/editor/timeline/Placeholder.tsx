// "Generating" slot (E2-T02, DL-134 (4)): a shot without a ready take. Same geometry and select behavior as TimelineClip; no thumbnails.
import type { EditorElement } from '@kine/schema';
import type { KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import { kineStore } from '../../store';
import type { KineState } from '../../store/types';
import { Text } from '../../ui/kit';
import styles from './Placeholder.module.css';

type Entities = KineState['entities'];
type PlaceholderElement = Extract<EditorElement, { type: 'placeholder' }>;

/** The take states that mean "being made" (`ATTEMPT_STATES`, packages/schema/src/events/attempt.ts:5). */
const IN_PROGRESS = new Set(['waiting', 'submitting', 'generating', 'downloading']);

/** "Generating…" when the shot's video card has an undeleted take in progress, else "No ready take" (A-E2-7). */
export function placeholderStatus(shotId: string, entities: Entities): string {
  const cards = Object.values(entities['cards'] ?? {}) as { id?: string; shot_id?: string; kind?: string; deleted_at?: number | null }[];
  const ids = new Set(cards.filter((c) => c.shot_id === shotId && c.kind === 'shot_video' && (c.deleted_at ?? null) === null).map((c) => c.id));
  const takes = Object.values(entities['takes'] ?? {}) as { card_id?: string; status?: string; deleted_at?: number | null }[];
  const busy = takes.some((t) => ids.has(t.card_id) && (t.deleted_at ?? null) === null && IN_PROGRESS.has(t.status ?? ''));
  return busy ? 'Generating…' : 'No ready take';
}

export function usePlaceholderStatus(shotId: string | null): string | null {
  return useStore(kineStore, (s) => (shotId === null ? null : placeholderStatus(shotId, s.entities)));
}

export interface PlaceholderProps {
  element: PlaceholderElement;
  left: number;
  width: number;
  /** The scene label, or null. */
  scene: string | null;
  selected: boolean;
  onSelect(id: string, mode: 'replace' | 'toggle'): void;
}

export function Placeholder({ element, left, width, scene, selected, onSelect }: PlaceholderProps) {
  const status = usePlaceholderStatus(element.shotId) ?? '';
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(element.id, e.key === 'Enter' && e.shiftKey ? 'toggle' : 'replace');
    }
  };
  const label = [element.name, status, scene].filter((x): x is string => x !== null).join(', ');
  return (
    <div role="button" tabIndex={0} aria-pressed={selected} aria-label={label} className={styles.slot} data-start={element.startTime} style={{ left, width }} onClick={(e) => onSelect(element.id, e.shiftKey || e.metaKey || e.ctrlKey ? 'toggle' : 'replace')} onKeyDown={key}>
      <Text className={styles.name}>{element.name}</Text>
      <Text className={styles.status}>{status}</Text>
    </div>
  );
}
