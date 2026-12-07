// V9-T05 (RV-05): pure ladder rules.
import { describe, expect, it } from 'vitest';
import type { LadderFinding, LadderRung } from '@kine/schema';
import { ladderFor, type LadderInput } from './ladder';

const none: Record<LadderRung, boolean> = { prompt_edit: false, reference_swap: false, model_change: false, reopen_upstream: false };
const review = (key: string): LadderFinding => ({ source: 'review', key, label: key, issueId: 'I1', severity: 'medium' });
const base = (over: Partial<LadderInput> = {}): LadderInput => ({
  takeId: 'T1', cardId: 'C1', shotId: 'S1', sceneId: 'SC1', findings: [review('text_or_watermark')], lookIds: [], planConfirmed: false, sceneApproved: false, tried: { ...none }, ...over,
});

describe('ladderFor', () => {
  it('no findings → no recommendation', () => {
    expect(ladderFor(base({ findings: [] })).recommended).toBeNull();
  });
  it('text_or_watermark on a first take → prompt_edit via take.revise naming the issue', () => {
    const l = ladderFor(base());
    expect(l.recommended).toBe('prompt_edit');
    expect(l.rungs[0]?.action).toEqual({ kind: 'command', type: 'take.revise', payload: { fromTakeId: 'T1', issueIds: ['I1'] } });
  });
  it('same issue after take.revise → reference_swap when a look exists, else model_change', () => {
    const tried = { ...none, prompt_edit: true };
    expect(ladderFor(base({ tried, lookIds: ['L1'] })).recommended).toBe('reference_swap');
    expect(ladderFor(base({ tried })).recommended).toBe('model_change');
  });
  it('character_inconsistency on a first take → reference_swap', () => {
    expect(ladderFor(base({ findings: [review('character_inconsistency')], lookIds: ['L1'] })).recommended).toBe('reference_swap');
  });
  it('QC-only black_frames → prompt_edit with edit_prompt', () => {
    const l = ladderFor(base({ findings: [{ source: 'qc', key: 'black_frames', label: 'Black frames', issueId: null, severity: 'warn' }] }));
    expect(l.recommended).toBe('prompt_edit');
    expect(l.rungs[0]?.action).toEqual({ kind: 'edit_prompt', cardId: 'C1' });
  });
  it('unapproved scene without a confirmed plan has no reopen_upstream rung; the others reopen as needed', () => {
    expect(ladderFor(base()).rungs.some((r) => r.rung === 'reopen_upstream')).toBe(false);
    expect(ladderFor(base({ planConfirmed: true })).rungs.at(-1)?.action).toMatchObject({ type: 'scene.reopenPlan' });
    expect(ladderFor(base({ sceneApproved: true })).rungs.at(-1)?.action).toMatchObject({ type: 'scene.reopen' });
  });
});
