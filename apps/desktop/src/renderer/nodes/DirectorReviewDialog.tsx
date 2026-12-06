// The Film node's Director review dialog (V12-T12, A-V12-T12-1): run `director.review`, read one batched fix list, open each scene or
// shot target. Nothing is applied (DL-50); Dismiss only hides an item for this session.
import { Delayed } from '../app/useDelayedFlag';
import { useEffect, useReducer } from 'react';
import { DIRECTOR_REVIEW_AREAS, type CommandMap, type QueryMap } from '@kine/schema';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal } from '../ui/kit';
import styles from './DirectorReviewDialog.module.css';
import { getKine } from '../kine';
import { useKine, select, kineStore, type KineState } from '../store';
import type { StoreApi } from 'zustand';
import { relativeTime } from '../home/studio/useStudio';

export type Review = CommandMap['director.review']['result']['review'];
export type Fix = Review['fixes'][number];
export type OpenTarget = { kind: 'scene' | 'shot'; id: string };

/** The slice of the bridge client the dialog uses (a stub in tests). */
export interface DirectorClient {
  query(name: 'director.lastReview', payload: Record<string, never>, stream: string): Promise<QueryMap['director.lastReview']['result']>;
  command(name: 'director.review', payload: Record<string, never>): Promise<CommandMap['director.review']['result']>;
}

/** Opens a review target: a scene opens its panel; a shot opens the inspector of its `shot_video` card (the store has no shot selection).
 *  A shot with no card yet (no video card made) has nothing to open, so the selection is left unchanged. */
export function openReviewTarget(t: OpenTarget, store: StoreApi<KineState> = kineStore): void {
  if (t.kind === 'scene') return select({ kind: 'scene', id: t.id }, store);
  const cards = (store.getState().entities['cards'] ?? {}) as Record<string, Record<string, unknown>>;
  const hit = Object.entries(cards).find(([, c]) => c['kind'] === 'shot_video' && c['shot_id'] === t.id);
  if (hit !== undefined) select({ kind: 'card', id: hit[0] }, store);
}

const AREA_LABEL: Record<(typeof DIRECTOR_REVIEW_AREAS)[number], string> = { story: 'Story', shots: 'Shots', sound: 'Sound', pacing: 'Pacing', rights: 'Rights' };

export interface DirectorState {
  loaded: boolean;
  review: Review | null;
  finishedAt: number | null;
  /** Indexes into `review.fixes` hidden for this session. */
  dismissed: number[];
  running: boolean;
  error: string | null;
}
export const initialState: DirectorState = { loaded: false, review: null, finishedAt: null, dismissed: [], running: false, error: null };
export type Action =
  | { t: 'loaded'; review: Review | null; finishedAt: number | null }
  | { t: 'running' }
  | { t: 'done'; review: Review; finishedAt: number }
  | { t: 'error'; message: string }
  | { t: 'dismiss'; index: number };

export function reduce(s: DirectorState, a: Action): DirectorState {
  switch (a.t) {
    case 'loaded':
      return { ...s, loaded: true, review: a.review, finishedAt: a.finishedAt, dismissed: [] };
    case 'running':
      return { ...s, running: true, error: null };
    case 'done':
      return { ...s, loaded: true, running: false, review: a.review, finishedAt: a.finishedAt, dismissed: [], error: null };
    case 'error':
      return { ...s, running: false, loaded: true, error: a.message };
    case 'dismiss':
      return { ...s, dismissed: [...s.dismissed, a.index] };
  }
}

const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message !== '' ? err.message : fallback);

export async function loadLast(kine: DirectorClient, stream: string, dispatch: (a: Action) => void): Promise<void> {
  try {
    const last = await kine.query('director.lastReview', {}, stream);
    dispatch({ t: 'loaded', review: last?.review ?? null, finishedAt: last?.finishedAt ?? null });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The last review could not be loaded') });
  }
}

export async function runReview(kine: DirectorClient, now: () => number, dispatch: (a: Action) => void): Promise<void> {
  dispatch({ t: 'running' });
  try {
    const r = await kine.command('director.review', {});
    dispatch({ t: 'done', review: r.review, finishedAt: now() });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The review could not be run') });
  }
}

/** Visible fixes grouped by area in the fixed area order, major first (stable within a severity). Keeps each fix's original index. */
export function groupFixes(review: Review, dismissed: readonly number[]): { area: (typeof DIRECTOR_REVIEW_AREAS)[number]; items: { fix: Fix; index: number }[] }[] {
  return DIRECTOR_REVIEW_AREAS.map((area) => ({
    area,
    items: review.fixes
      .map((fix, index) => ({ fix, index }))
      .filter((x) => x.fix.area === area && !dismissed.includes(x.index))
      .sort((a, b) => Number(b.fix.severity === 'major') - Number(a.fix.severity === 'major') || a.index - b.index),
  })).filter((g) => g.items.length > 0);
}

export function DirectorReviewView({ s, now, onRun, onOpen, onDismiss, onClose }: { s: DirectorState; now: number; onRun(): void; onOpen(t: OpenTarget): void; onDismiss(index: number): void; onClose(): void }) {
  if (!s.loaded && s.error === null) return <DialogBody><Delayed><p className="k-dialog__text">Loading…</p></Delayed></DialogBody>;
  const groups = s.review === null ? [] : groupFixes(s.review, s.dismissed);
  return (
    <>
      <DialogBody>
        {s.review === null ? (
          <p className="k-dialog__text">No review yet.</p>
        ) : (
          <>
            <p className="k-dialog__text" data-section="review-summary">{s.review.summary}</p>
            {s.finishedAt === null ? null : <p className="k-node__sub">Reviewed {relativeTime(s.finishedAt, now)}</p>}
            {groups.length === 0 ? <p className="k-dialog__text">Nothing to fix.</p> : null}
            {groups.map((g) => (
              <div className="k-section" key={g.area} data-section={`area-${g.area}`}>
                <div className="k-field__label">{AREA_LABEL[g.area]}</div>
                {g.items.map(({ fix, index }) => (
                  <div className={`k-frow ${styles['fix']}`} key={index} data-testid="review-fix" data-severity={fix.severity}>
                    <span className="k-node__sub">
                      {fix.severity === 'major' ? 'Major · ' : ''}
                      {fix.problem} — {fix.fix}
                    </span>
                    <span className="k-spacer" />
                    {fix.target.kind !== 'film' && fix.target.id !== null ? (
                      <Button variant="secondary" size="sm" onPress={() => onOpen({ kind: fix.target.kind as 'scene' | 'shot', id: fix.target.id as string })}>Open</Button>
                    ) : null}
                    <Button variant="quiet" size="sm" onPress={() => onDismiss(index)}>Dismiss</Button>
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
        {s.error === null ? null : <span className="k-field__help k-field--error" role="alert">{s.error}</span>}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" aria-busy={s.running} isDisabled={s.running} onPress={onRun}>{s.running ? 'Reviewing…' : s.review === null ? 'Run review' : 'Run again'}</Button>
        <span className="k-spacer" />
        <Button variant="secondary" onPress={onClose}>Close</Button>
      </DialogFooter>
    </>
  );
}

export function DirectorReviewDialog({ onClose, onOpen, client }: { onClose(): void; onOpen(t: OpenTarget): void; client?: DirectorClient }) {
  const kine = client ?? (getKine() as unknown as DirectorClient);
  const projectId = useKine((st) => st.ui.projectId);
  const stream = `project:${projectId ?? ''}`;
  const [s, dispatch] = useReducer(reduce, initialState);
  useEffect(() => {
    void loadLast(kine, stream, dispatch);
  }, [kine, stream]);
  return (
    <Modal isOpen onOpenChange={(o) => { if (!o) onClose(); }} className={`react-aria-Modal ${styles['modal']}`}>
      <Dialog aria-label="Director review">
        <Heading slot="title">Director review</Heading>
        <DirectorReviewView
        s={s}
        now={Date.now()}
        onRun={() => void runReview(kine, Date.now, dispatch)}
        onOpen={(t) => {
          onClose();
          onOpen(t);
        }}
        onDismiss={(index) => dispatch({ t: 'dismiss', index })}
        onClose={onClose}
        />
      </Dialog>
    </Modal>
  );
}
