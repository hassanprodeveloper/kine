// V9-T09 (RV-09): the Review section with a stubbed bridge. No DOM library: the view renders to static markup and the presses are the
// exported functions the buttons call.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LadderAction } from '@kine/schema';
import { confirmFix, loadReview, runQc, runReview, startFix, TakeReviewView, type ReviewData, type TakeReviewViewProps } from './TakeReview';

const T = '01HZZZZZZZZZZZZZZZZZZZZZZZ';
const stream = 'project:p1' as const;
const scores = { identity: 4, action: 2, camera: 5, look: 3, technical: 3 };
const review = { scores, pass: false, summary: 'The action is off.', issueIds: ['i1'], runId: 'r', reviewedAt: 1 };
const issue = { id: 'i1', takeId: T, cardKind: 'shot_video', modelId: null, subjectIds: [], category: 'composition', severity: 'high', description: 'No walking', fixInstruction: 'Make her walk', likelyCause: 'prompt', source: 'review', note: null, pin: null, resolvedByTakeId: null, lessonId: null, createdAt: 1 };
const reviseAction: LadderAction = { kind: 'command', type: 'take.revise', payload: { fromTakeId: T, issueIds: ['i1'] } };

function bridge(over: { review?: unknown; qc?: unknown; recommended?: string | null; rungs?: unknown[]; reject?: string } = {}) {
  const sent = { commands: [] as { type: string; payload: unknown }[], queries: [] as string[] };
  const kine = {
    command: vi.fn((type: string, payload: unknown) => {
      sent.commands.push({ type, payload });
      return over.reject !== undefined ? Promise.reject(new Error(over.reject)) : Promise.resolve({});
    }),
    query: vi.fn((type: string) => {
      sent.queries.push(type);
      if (type === 'take.detail') return Promise.resolve({ review: over.review === undefined ? null : { review: over.review, qc: over.qc ?? null, fixRound: null } });
      if (type === 'take.ladder') return Promise.resolve({ findings: [], recommended: over.recommended ?? null, rungs: over.rungs ?? [] });
      if (type === 'take.issues') return Promise.resolve({ issues: [issue] });
      if (type === 'take.reviseEstimate') return Promise.resolve({ credits: 12 });
      if (type === 'catalog.models') return Promise.resolve({ models: [{ id: 'm1', displayName: 'Model One', modality: 'video' }], availability: [{ modelId: 'm1', available: true }] });
      return Promise.resolve({});
    }),
  };
  return { kine: kine as never, sent };
}

const base: TakeReviewViewProps = { projectId: 'p1', data: null, busy: null, error: null, onReview: () => undefined, onCheckMedia: () => undefined, onFix: () => undefined };
const html = (over: Partial<TakeReviewViewProps>): string => renderToStaticMarkup(<TakeReviewView {...base} {...over} />);
const data = (over: Partial<ReviewData>): ReviewData => ({ review: null, qc: null, issues: [], recommended: null, action: null, ...over });

describe('take review section', () => {
  it('a mount sends only the two queries and no command', async () => {
    const { kine, sent } = bridge();
    const d = await loadReview(kine, stream, T);
    expect(sent.commands).toEqual([]);
    expect(sent.queries).toEqual(['take.detail', 'take.ladder']);
    expect(d.review).toBeNull();
  });

  it('Review sends take.review once; the refetch shows five scores and the issues', async () => {
    const { kine, sent } = bridge({ review });
    await runReview(kine, stream, T);
    expect(sent.commands).toEqual([{ type: 'take.review', payload: { takeId: T } }]);
    const d = await loadReview(kine, stream, T);
    expect(d.issues).toHaveLength(1);
    const out = html({ data: d });
    for (const row of ['Identity 4/5', 'Action 2/5', 'Camera 5/5', 'Look 3/5', 'Technical 3/5']) expect(out).toContain(row);
    expect(out).toContain('Below the line');
    expect(out).toContain('No walking');
    expect(out).toContain('Make her walk');
  });

  it('a passing review shows Passes', () => {
    expect(html({ data: data({ review: { ...review, pass: true, issueIds: [] } }) })).toContain('Passes');
  });

  it('Check media sends take.runQc and lists the findings, contact sheet and strips', async () => {
    const { kine, sent } = bridge();
    await runQc(kine, stream, T);
    expect(sent.commands).toEqual([{ type: 'take.runQc', payload: { takeId: T } }]);
    const qc = {
      findings: [{ check: 'black_frames', severity: 'warn', message: 'Black frames at 1 s', atMs: 1000, durationMs: 200, value: null }],
      measured: { durationMs: 5000, hasAudio: true, integratedLufs: null },
      contactSheet: { assetId: 'a1', relPath: 'x' },
      strips: [{ assetId: 'a2', relPath: 'y' }],
      ranAt: 1,
    };
    const out = html({ data: data({ qc: qc as never }) });
    expect(out).toContain('Black frames at 1 s');
    expect(out).toContain('k-badge--warning');
    expect(out).toContain('app-media://p/p1/a1?v=original');
    expect(out).toContain('alt="Strip 1 of the take"');
    expect(html({ data: data({ qc: { ...qc, findings: [] } as never }) })).toContain('No problems found');
  });

  it('the revise next fix opens the quote before sending anything', async () => {
    const { kine, sent } = bridge();
    const step = await startFix(kine, stream, T, reviseAction, { openShot: vi.fn(), openLook: vi.fn() });
    expect(step).toEqual({ kind: 'quote', estimate: { credits: 12 } });
    expect(sent.commands).toEqual([]);
    expect(html({ data: data({ action: reviseAction }), step })).toContain('About 12 credits');
    await confirmFix(kine, stream, T, reviseAction, null);
    expect(sent.commands).toEqual([{ type: 'take.revise', payload: { fromTakeId: T, issueIds: ['i1'], withLessons: true } }]);
  });

  it('edit_prompt and open_look open panels and send nothing; the model fix needs a pick', async () => {
    const { kine, sent } = bridge();
    const deps = { openShot: vi.fn(), openLook: vi.fn() };
    await startFix(kine, stream, T, { kind: 'edit_prompt', cardId: 'c1' }, deps);
    await startFix(kine, stream, T, { kind: 'open_look', lookIds: ['l1'] }, deps);
    expect(deps.openShot).toHaveBeenCalledWith('c1');
    expect(deps.openLook).toHaveBeenCalledWith(['l1']);
    const model: LadderAction = { kind: 'command', type: 'shot.update', payload: { shotId: 's1' }, needs: 'modelId' };
    const step = await startFix(kine, stream, T, model, deps);
    expect(step).toEqual({ kind: 'model', models: [{ id: 'm1', name: 'Model One' }] });
    expect(sent.commands).toEqual([]);
    await confirmFix(kine, stream, T, model, 'm1');
    expect(sent.commands).toEqual([{ type: 'shot.update', payload: { shotId: 's1', modelId: 'm1' } }]);
  });

  it('reopen asks for the confirm first', async () => {
    const { kine, sent } = bridge();
    const a: LadderAction = { kind: 'command', type: 'scene.reopen', payload: { sceneId: 's1' } };
    expect(await startFix(kine, stream, T, a, { openShot: vi.fn(), openLook: vi.fn() })).toEqual({ kind: 'reopen', plan: false, sceneId: 's1' });
    expect(sent.commands).toEqual([]);
  });

  it('shows the next fix button and an engine error', () => {
    const out = html({ data: data({ recommended: 'prompt_edit', action: reviseAction }), error: 'Claude is not signed in' });
    expect(out).toContain('Next fix');
    expect(out).toContain('Regenerate with the fixes');
    expect(out).toContain('k-field--error');
    expect(out).toContain('Claude is not signed in');
  });

  it('an engine error from the command rejects with its message', async () => {
    const { kine } = bridge({ reject: 'Claude is not signed in' });
    await expect(runReview(kine, stream, T)).rejects.toThrow('Claude is not signed in');
  });
});
