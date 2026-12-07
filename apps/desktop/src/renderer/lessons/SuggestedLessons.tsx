// DL-100 (8.5): the proposed lessons, each with Approve / Edit / Dismiss. Approve → `lesson.approve`, Dismiss → `lesson.dismiss`,
// Edit → an input, Save → `lesson.update` (text of at most 25 words). The parent refetches through `onChanged`.
import { useState } from 'react';
import type { QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { SectionHeader } from '../ui';
import { Button, TextField } from '../ui/kit';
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
              <TextField aria-label="Lesson text" autoFocus value={editing.text} onChange={(text) => setEditing({ id: l.id, text })} />
            ) : (
              <span>{l.text}</span>
            )}
            <div className={styles['row']}>
              <span className={`${styles['note']} caption ${styles['grow']}`}>{`Seen in ${l.evidenceCount} ${l.evidenceCount === 1 ? 'take' : 'takes'}`}</span>
              {editing?.id === l.id ? (
                <>
                  <Button variant="quiet" size="sm" onPress={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" size="sm" onPress={() => run(getKine().command('lesson.update', { lessonId: l.id, text: editing.text.trim() }, stream))}>
                    Save
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="quiet" size="sm" onPress={() => run(getKine().command('lesson.dismiss', { lessonId: l.id }, stream))}>
                    Dismiss
                  </Button>
                  <Button variant="secondary" size="sm" onPress={() => setEditing({ id: l.id, text: l.text })}>
                    Edit
                  </Button>
                  <Button variant="primary" size="sm" onPress={() => run(getKine().command('lesson.approve', { lessonId: l.id }, stream))}>
                    Approve
                  </Button>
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
