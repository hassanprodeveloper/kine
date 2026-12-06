// DL-100 (8.5): the film's lessons in a kit Modal dialog opened from the Film node: the suggested ones first, then the approved and
// retired ones with scope, evidence, last used and an enable switch (`lesson.setEnabled`; off retires, on approves again).
import { useEffect, useState } from 'react';
import type { LessonItem } from './SuggestedLessons';
import { SuggestedLessons } from './SuggestedLessons';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Switch } from '../ui/kit';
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
  /** PL-51: this film's opt-in to app-wide model lessons. */
  useAppLessons?: boolean;
  onUseAppLessons?(enabled: boolean): void;
}

/** PL-51: Promote shows only on an approved lesson scoped to a model. */
export const canPromote = (l: Pick<LessonItem, 'status' | 'scopeKind' | 'modelId'>): boolean => l.status === 'approved' && l.scopeKind === 'model' && l.modelId !== null;

/** The dialog content as a pure view. */
export function LessonsPanelBody({ lessons, stream, onChanged, onClose, useAppLessons = false, onUseAppLessons }: LessonsPanelProps) {
  const proposed = lessons.filter((l) => l.status === 'proposed');
  const kept = lessons.filter((l) => l.status === 'approved' || l.status === 'retired');
  const toggle = (l: LessonItem): void => {
    void getKine()
      .command('lesson.setEnabled', { lessonId: l.id, enabled: l.status !== 'approved' }, stream)
      .then(onChanged, () => undefined);
  };
  const promote = (l: LessonItem): void => {
    void getKine().command('lesson.promoteToApp', { lessonId: l.id }, stream).then(onChanged, () => undefined);
  };
  return (
    <>
      <DialogBody className={styles['scroll']}>
        {onUseAppLessons === undefined ? null : (
          <div className={styles['row']}>
            <span className={styles['grow']}>Use lessons from other films</span>
            <Switch aria-label="Use lessons from other films" isSelected={useAppLessons} onChange={onUseAppLessons}>
              {null}
            </Switch>
          </div>
        )}
        <SuggestedLessons lessons={proposed} stream={stream} onChanged={onChanged} />
        {kept.length === 0 ? (
          <p className="k-dialog__text">{proposed.length === 0 ? 'No lessons yet. Report an issue on a take and Claude can suggest one.' : 'No approved lessons yet.'}</p>
        ) : (
          <ul className={styles['list']} data-testid="lesson-list">
            {kept.map((l) => (
              <li key={l.id} className={styles['item']} data-testid="lesson-row">
                <div className={styles['row']}>
                  <span className={styles['grow']}>{l.text}</span>
                  <Switch aria-label={`Enable: ${l.text}`} isSelected={l.status === 'approved'} onChange={() => toggle(l)}>
                    {null}
                  </Switch>
                  {canPromote(l) ? (
                    <Button variant="quiet" size="sm" onPress={() => promote(l)}>
                      Promote
                    </Button>
                  ) : null}
                </div>
                <span className={`${styles['note']} caption caption`}>{`${scopeLabel(l)} · seen in ${l.evidenceCount} ${l.evidenceCount === 1 ? 'take' : 'takes'} · ${lastUsedLabel(l.lastAppliedAt)}${l.status === 'retired' ? ' · Retired' : ''}`}</span>
              </li>
            ))}
          </ul>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" size="sm" onPress={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}

export function LessonsPanel(p: LessonsPanelProps) {
  const [useApp, setUseApp] = useState(false);
  useEffect(() => {
    let live = true;
    getKine().query('lessons.list', {}, p.stream).then((r) => void (live && setUseApp(r.useAppLessons)), () => undefined);
    return () => void (live = false);
  }, [p.stream]);
  const change = (enabled: boolean): void => {
    setUseApp(enabled);
    void getKine().command('lesson.setUseAppLessons', { enabled }, p.stream).catch(() => setUseApp(!enabled));
  };
  return (
    <Modal isOpen onOpenChange={(o) => (o ? undefined : p.onClose())} className={`react-aria-Modal ${styles['modal'] ?? ''}`}>
      <Dialog aria-label="Lessons">
        <Heading slot="title">Lessons</Heading>
        <LessonsPanelBody {...p} useAppLessons={useApp} onUseAppLessons={change} />
      </Dialog>
    </Modal>
  );
}
