// DL-100 (8.5): the proposed lessons, each with Approve / Edit / Dismiss. Approve → `lesson.approve`, Dismiss → `lesson.dismiss`,
// Edit → an input, Save → `lesson.update` (text of at most 25 words). The parent refetches through `onChanged`.
import { useState } from 'react';
import type { QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { Input, SectionHeader } from '../ui';
import styles from './Lessons.module.css';

export type LessonItem = QueryMap['lessons.list']['result']['lessons'][number];

export interface SuggestedLessonsProps {
  lessons: readonly LessonItem[];
  stream?: `project:${string}` | undefined;
  onChanged(): void;
}

export function SuggestedLessons({ lessons, stream, onChanged }: SuggestedLessonsProps) {
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (p: Promise<unknown>): void => {
    setError(null);
    p.then(() => {
      setEditing(null);
      onChanged();
    }).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };
  if (lessons.length === 0) return null;
  return (
    <section aria-label="Suggested lessons" data-testid="suggested-lessons">
      <SectionHeader>Suggested lessons</SectionHeader>
      <ul className={styles['list']}>
        {lessons.map((l) => (
          <li key={l.id} className={styles['item']} data-testid="suggested-lesson">
            {editing?.id === l.id ? (
              <Input aria-label="Lesson text" value={editing.text} onChange={(e) => setEditing({ id: l.id, text: e.target.value })} />
            ) : (
              <span>{l.text}</span>
            )}
            <div className={styles['row']}>
              <span className={`${styles['note']} ${styles['grow']}`}>{`Seen in ${l.evidenceCount} ${l.evidenceCount === 1 ? 'take' : 'takes'}`}</span>
              {editing?.id === l.id ? (
                <>
                  <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                  <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={() => run(getKine().command('lesson.update', { lessonId: l.id, text: editing.text.trim() }, stream))}>
                    Save
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => run(getKine().command('lesson.dismiss', { lessonId: l.id }, stream))}>
                    Dismiss
                  </button>
                  <button type="button" className="k-btn k-btn--outline k-btn--sm" onClick={() => setEditing({ id: l.id, text: l.text })}>
                    Edit
                  </button>
                  <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={() => run(getKine().command('lesson.approve', { lessonId: l.id }, stream))}>
                    Approve
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error !== null ? (
        <span className="caption" role="alert">
          {error}
        </span>
      ) : null}
    </section>
  );
}
