import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { initialReview, loadLastReview, reduceReview, runScriptReview, ScriptReviewView, sortProblems, type ReviewAction, type ReviewState, type ScriptReviewClient, type ScriptReviewResult } from './ScriptReview';

const review = (): ScriptReviewResult => ({
  summary: 'Tight script, two gaps.',
  problems: [
    { area: 'pacing', sceneNumber: 2, problem: 'Slow middle', suggestion: 'Cut a beat', severity: 'minor' },
    { area: 'structure', sceneNumber: 1, problem: 'No hook', suggestion: 'Open on action', severity: 'major' },
    { area: 'clarity', sceneNumber: null, problem: 'Vague ending', suggestion: 'State the outcome', severity: 'minor' },
  ],
});
const stub = (last: unknown = null, fail?: Error) => {
  const query = vi.fn(() => Promise.resolve(last));
  const command = vi.fn(() => (fail ? Promise.reject(fail) : Promise.resolve({ runId: 'r1', review: review() })));
  return { kine: { query, command } as unknown as ScriptReviewClient, query, command };
};
const drive = () => {
  let s: ReviewState = initialReview;
  return { get: () => s, dispatch: (a: ReviewAction): void => { s = reduceReview(s, a); } };
};
const view = (s: ReviewState, sceneIds: string[] = ['sc1']): string => renderToStaticMarkup(<ScriptReviewView s={s} sceneIds={sceneIds} onRun={() => undefined} onOpenScene={() => undefined} />);

describe('Script review section', () => {
  it('before any run shows only Review script', async () => {
    const { kine } = stub(null);
    const d = drive();
    await loadLastReview(kine, 'project:p', d.dispatch);
    const h = view(d.get());
    expect(h).toContain('Review script');
    expect(h).not.toContain('script-problem');
    expect(h).not.toContain('review-summary');
  });

  it('after a stubbed result lists summary and problems, major first', async () => {
    const { kine, command } = stub();
    const d = drive();
    await runScriptReview(kine, 'project:p', d.dispatch);
    expect(command).toHaveBeenCalledWith('script.review', {}, 'project:p');
    const h = view(d.get());
    expect(h).toContain('Tight script, two gaps.');
    expect(h.indexOf('No hook')).toBeLessThan(h.indexOf('Slow middle'));
    expect(h).toContain('Open on action');
    expect(h).toContain('Review again');
    expect(sortProblems(review().problems)[0]?.severity).toBe('major');
  });

  it('groups problems by area in SCRIPT_REVIEW_AREAS order, major first inside a group, with wrapping text', () => {
    const r: ScriptReviewResult = {
      summary: 's',
      problems: [
        { area: 'pacing', sceneNumber: null, problem: 'P minor', suggestion: 'x', severity: 'minor' },
        { area: 'structure', sceneNumber: 1, problem: 'S one', suggestion: 'x', severity: 'minor' },
        { area: 'pacing', sceneNumber: 2, problem: 'P major', suggestion: 'x', severity: 'major' },
      ],
    };
    const h = view({ review: r, running: false, error: null });
    expect((h.match(/data-testid="script-review-group"/g) ?? []).length).toBe(2);
    expect(h.indexOf('Structure')).toBeLessThan(h.indexOf('Pacing'));
    expect(h).not.toContain('Character');
    expect(h.indexOf('P major')).toBeLessThan(h.indexOf('P minor'));
    expect(h).toContain('Major · ');
    expect(h).not.toContain('nodrag');
    expect(h).not.toContain('nowrap');
  });

  it('links a scene number only when that scene row exists', () => {
    const s: ReviewState = { review: review(), running: false, error: null };
    const h = view(s, ['sc1']);
    expect(h).toContain('<button');
    expect(h).toContain('Scene 1</button>');
    expect(h).not.toContain('Scene 2</button>');
    expect(h).toContain('Scene 2');
  });

  it('disables the button while running', () => {
    const h = view({ ...initialReview, running: true });
    expect(h).toContain('disabled');
    expect(h).toContain('Reviewing…');
  });

  it('shows no_script as an inline error', async () => {
    const { kine } = stub(null, new Error('no_script: nothing'));
    const d = drive();
    await runScriptReview(kine, 'project:p', d.dispatch);
    expect(d.get().running).toBe(false);
    expect(view(d.get())).toContain('Paste a script first.');
  });

  it('has no edit or apply control', () => {
    const h = view({ review: review(), running: false, error: null });
    expect(h).not.toMatch(/Apply|Rewrite|Edit|textarea/i);
  });
});
