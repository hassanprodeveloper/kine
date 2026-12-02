// DL-100 (2): deterministic grouping of issues into candidate lessons.
import { describe, expect, it } from 'vitest';
import { groupIssues, scopeOf, type GroupableIssue } from './promote';

const mk = (o: Partial<GroupableIssue>): GroupableIssue => ({
  id: 'i', takeId: 't1', category: 'anatomy_artifact', likelyCause: 'prompt', lookId: null, subjectIds: [], modelId: 'm', cardKind: 'shot_video', lessonId: null, ...o,
});

describe('scopeOf', () => {
  it('prefers the look, then the first subject, then model + card kind, then card kind', () => {
    expect(scopeOf(mk({ lookId: 'l1', subjectIds: ['s1'] }))).toEqual({ scopeKind: 'look', scopeId: 'l1', modelId: null, cardKind: null });
    expect(scopeOf(mk({ subjectIds: ['s1', 's2'] }))).toEqual({ scopeKind: 'subject', scopeId: 's1', modelId: null, cardKind: null });
    expect(scopeOf(mk({}))).toEqual({ scopeKind: 'model', scopeId: 'm', modelId: 'm', cardKind: 'shot_video' });
    expect(scopeOf(mk({ modelId: null }))).toEqual({ scopeKind: 'card_kind', scopeId: 'shot_video', modelId: null, cardKind: 'shot_video' });
  });
});

describe('groupIssues', () => {
  it('one issue is not a candidate', () => {
    expect(groupIssues([mk({})]).filter((g) => g.candidate)).toEqual([]);
  });
  it('two takes, same look and category: one candidate with 2 takes', () => {
    const g = groupIssues([mk({ id: 'a', takeId: 't1', lookId: 'l1' }), mk({ id: 'b', takeId: 't2', lookId: 'l1' })]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'anatomy_artifact', candidate: true, takeIds: ['t1', 't2'] });
  });
  it('two issues on the same take do not count twice', () => {
    expect(groupIssues([mk({ id: 'a', lookId: 'l1' }), mk({ id: 'b', lookId: 'l1' })])[0]!.candidate).toBe(false);
  });
  it('a different category or scope is a different group', () => {
    const g = groupIssues([mk({ takeId: 't1', lookId: 'l1' }), mk({ takeId: 't2', lookId: 'l2' }), mk({ takeId: 't3', lookId: 'l1', category: 'composition' })]);
    expect(g).toHaveLength(3);
    expect(g.some((x) => x.candidate)).toBe(false);
  });
  it('two random issues are never a candidate; one non-random makes it one', () => {
    expect(groupIssues([mk({ takeId: 't1', likelyCause: 'random' }), mk({ takeId: 't2', likelyCause: 'random' })])[0]!.candidate).toBe(false);
    expect(groupIssues([mk({ takeId: 't1', likelyCause: 'random' }), mk({ takeId: 't2', likelyCause: 'model_limit' })])[0]!.candidate).toBe(true);
  });
  it('unanalysed issues (no category) are skipped; a third take adds to the same group', () => {
    const g = groupIssues([mk({ takeId: 't1', category: null }), mk({ takeId: 't1' }), mk({ takeId: 't2' }), mk({ takeId: 't3' })]);
    expect(g).toHaveLength(1);
    expect(g[0]!.takeIds).toEqual(['t1', 't2', 't3']);
  });
});
