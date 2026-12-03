// DL-100 (8.5): the film's lessons in a `k-dialog` opened from the Film node: the suggested ones first, then the approved and
// retired ones with scope, evidence, last used and an enable switch (`lesson.setEnabled`; off retires, on approves again).
import type { LessonItem } from './SuggestedLessons';
import { SuggestedLessons } from './SuggestedLessons';
import { Dialog } from '../sheets/Dialog';
import { getKine } from '../kine';
import styles from './Lessons.module.css';

/** "Whole film", "Look: <id>", "Model: <id>"… */
export function scopeLabel(l: Pick<LessonItem, 'scopeKind' | 'scopeId' | 'modelId' | 'cardKind'>): string {
  if (l.scopeKind === 'film') return 'Whole film';
  const name = { subject: 'Subject', look: 'Look', model: 'Model', card_kind: 'Card kind' }[l.scopeKind];
  return `${name}: ${l.scopeId ?? l.modelId ?? l.cardKind ?? 'any'}`;
}

export const lastUsedLabel = (at: number | null): string => (at === null ? 'Not used yet' : `Last used ${new Date(at).toLocaleDateString()}`);

export interface LessonsPanelProps {
  lessons: readonly LessonItem[];
  stream?: `project:${string}` | undefined;
  onChanged(): void;
  onClose(): void;
}

/** The dialog content as a pure view. */
export function LessonsPanelBody({ lessons, stream, onChanged, onClose }: LessonsPanelProps) {
  const proposed = lessons.filter((l) => l.status === 'proposed');
  const kept = lessons.filter((l) => l.status === 'approved' || l.status === 'retired');
  const toggle = (l: LessonItem): void => {
    void getKine()
      .command('lesson.setEnabled', { lessonId: l.id, enabled: l.status !== 'approved' }, stream)
      .then(onChanged, () => undefined);
  };
  return (
    <>
      <div className={styles['scroll']}>
        <SuggestedLessons lessons={proposed} stream={stream} onChanged={onChanged} />
        {kept.length === 0 ? (
          <p className="k-dialog__text">{proposed.length === 0 ? 'No lessons yet. Report an issue on a take and Claude can suggest one.' : 'No approved lessons yet.'}</p>
        ) : (
          <ul className={styles['list']} data-testid="lesson-list">
            {kept.map((l) => (
              <li key={l.id} className={styles['item']} data-testid="lesson-row">
                <div className={styles['row']}>
                  <span className={styles['grow']}>{l.text}</span>
                  <button className="k-switch" type="button" role="switch" aria-checked={l.status === 'approved'} aria-label={`Enable: ${l.text}`} onClick={() => toggle(l)} />
                </div>
                <span className={styles['note']}>{`${scopeLabel(l)} · seen in ${l.evidenceCount} ${l.evidenceCount === 1 ? 'take' : 'takes'} · ${lastUsedLabel(l.lastAppliedAt)}${l.status === 'retired' ? ' · Retired' : ''}`}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}

export function LessonsPanel(p: LessonsPanelProps) {
  return (
    <Dialog title="Lessons" onClose={p.onClose} width={560}>
      <LessonsPanelBody {...p} />
    </Dialog>
  );
}
