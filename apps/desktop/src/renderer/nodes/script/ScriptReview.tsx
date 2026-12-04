// Script review section of the Script node (V5-T14, A-V5-T14-1): "Review script" runs `script.review`, then lists the summary and
// the problems, major first. It never edits or rewrites the script (DL-50); the human decides.
import { useEffect, useReducer } from 'react';
import { SCRIPT_REVIEW_AREAS, type CommandMap, type QueryMap } from '@kine/schema';
import { Button } from '../../ui';
import { getKine } from '../../kine';
import { select, useKine } from '../../store';
import { sortedScenes } from '../ScenesNode';

export type ScriptReviewResult = CommandMap['script.review']['result']['review'];
export type ScriptProblem = ScriptReviewResult['problems'][number];

/** The slice of the bridge client the section uses (a stub in tests). */
export interface ScriptReviewClient {
  query(name: 'script.lastReview', payload: Record<string, never>, stream: string): Promise<QueryMap['script.lastReview']['result']>;
  command(name: 'script.review', payload: Record<string, never>, stream: string): Promise<CommandMap['script.review']['result']>;
}

export interface ReviewState {
  review: ScriptReviewResult | null;
  running: boolean;
  error: string | null;
}
export const initialReview: ReviewState = { review: null, running: false, error: null };
export type ReviewAction = { t: 'loaded'; review: ScriptReviewResult | null } | { t: 'running' } | { t: 'done'; review: ScriptReviewResult } | { t: 'error'; message: string };

export function reduceReview(s: ReviewState, a: ReviewAction): ReviewState {
  switch (a.t) {
    case 'loaded':
      return s.running ? s : { ...s, review: a.review };
    case 'running':
      return { ...s, running: true, error: null };
    case 'done':
      return { review: a.review, running: false, error: null };
    case 'error':
      return { ...s, running: false, error: a.message };
  }
}

/** `no_script:` shows the existing inline error pattern with plain words; any other message is shown as is. */
export function reviewErrorText(err: unknown): string {
  const m = err instanceof Error ? err.message : '';
  if (m.startsWith('no_script:')) return 'Paste a script first.';
  return m !== '' ? m : 'The review could not be run';
}

export async function loadLastReview(kine: ScriptReviewClient, stream: string, dispatch: (a: ReviewAction) => void): Promise<void> {
  try {
    const last = await kine.query('script.lastReview', {}, stream);
    dispatch({ t: 'loaded', review: last?.review ?? null });
  } catch {
    dispatch({ t: 'loaded', review: null });
  }
}

export async function runScriptReview(kine: ScriptReviewClient, stream: string, dispatch: (a: ReviewAction) => void): Promise<void> {
  dispatch({ t: 'running' });
  try {
    const r = await kine.command('script.review', {}, stream);
    dispatch({ t: 'done', review: r.review });
  } catch (e) {
    dispatch({ t: 'error', message: reviewErrorText(e) });
  }
}

const AREA_LABEL: Record<(typeof SCRIPT_REVIEW_AREAS)[number], string> = {
  structure: 'Structure',
  character: 'Character',
  dialogue: 'Dialogue',
  pacing: 'Pacing',
  clarity: 'Clarity',
  continuity: 'Continuity',
};

/** Major problems first, original order kept within a severity. */
export function sortProblems(problems: readonly ScriptProblem[]): ScriptProblem[] {
  return problems
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Number(b.p.severity === 'major') - Number(a.p.severity === 'major') || a.i - b.i)
    .map((x) => x.p);
}

export function ScriptReviewView({ s, sceneIds, onRun, onOpenScene }: { s: ReviewState; sceneIds: readonly string[]; onRun(): void; onOpenScene(id: string): void }) {
  const problems = s.review === null ? [] : sortProblems(s.review.problems);
  return (
    <div className="k-section nodrag nowheel" data-testid="script-review">
      {s.review === null ? null : (
        <>
          <p className="k-node__sub" data-section="review-summary">{s.review.summary}</p>
          {problems.length === 0 ? <p className="k-node__sub">No problems found.</p> : null}
          {problems.map((p, i) => {
            const sceneId = p.sceneNumber === null ? undefined : sceneIds[p.sceneNumber - 1];
            return (
              <div className="k-frow" key={i} data-testid="script-problem" data-severity={p.severity}>
                <span className="k-node__sub">
                  {p.severity === 'major' ? 'Major · ' : ''}
                  {AREA_LABEL[p.area]}
                  {p.sceneNumber === null ? null : ' · '}
                  {p.sceneNumber === null ? null : sceneId !== undefined ? (
                    <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => onOpenScene(sceneId)}>{`Scene ${p.sceneNumber}`}</button>
                  ) : (
                    `Scene ${p.sceneNumber}`
                  )}
                  {` — ${p.problem} Suggestion: ${p.suggestion}`}
                </span>
              </div>
            );
          })}
        </>
      )}
      {s.error === null ? null : <span className="k-field__help k-field--error" role="alert">{s.error}</span>}
      <Button className="k-btn--sm" aria-busy={s.running} disabled={s.running} onClick={onRun}>{s.running ? 'Reviewing…' : s.review === null ? 'Review script' : 'Review again'}</Button>
    </div>
  );
}

export function ScriptReview({ client }: { client?: ScriptReviewClient }) {
  const kine = client ?? (getKine() as unknown as ScriptReviewClient);
  const projectId = useKine((st) => st.ui.projectId);
  const stream = `project:${projectId ?? ''}`;
  const scenes = useKine((st) => st.entities['scenes']);
  const [s, dispatch] = useReducer(reduceReview, initialReview);
  useEffect(() => {
    void loadLastReview(kine, stream, dispatch);
  }, [kine, stream]);
  return <ScriptReviewView s={s} sceneIds={sortedScenes(scenes).map((x) => x.id)} onRun={() => void runScriptReview(kine, stream, dispatch)} onOpenScene={(id) => select({ kind: 'scene', id })} />;
}
