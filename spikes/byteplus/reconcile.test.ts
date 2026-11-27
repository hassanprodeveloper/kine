import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchCandidates, paramsFromEntry, type ListItem } from './reconcile.ts';

const T0 = 1_800_000_000_000; // submit_started_at, epoch ms
const sec = (offsetMs: number) => (T0 + offsetMs) / 1000;
const P = { resolution: '480p', ratio: '16:9', duration: 4, draft: false };
// shaped like the docs list item (Q-S-4 §3): created_at unix seconds, resolution/ratio/duration/draft/status
const item = (id: string, over: Partial<ListItem> = {}): ListItem =>
  ({ id, model: 'dreamina-seedance-2-5-260628', status: 'running', created_at: sec(1000), resolution: '480p', ratio: '16:9', duration: 4, draft: false, ...over });
const run = (items: ListItem[], claimed: string[] = [], params = P) => matchCandidates(items, { submitStartedAt: T0, params }, claimed);

test('0 candidates -> none', () => {
  assert.deepEqual(run([]), { outcome: 'none', candidates: [] });
});
test('1 candidate -> match', () => {
  const r = run([item('a')]);
  assert.equal(r.outcome, 'match');
  assert.deepEqual(r.candidates.map((c) => c.id), ['a']);
});
test('>1 candidates -> ambiguous with the list', () => {
  const r = run([item('a'), item('b', { created_at: sec(50_000) })]);
  assert.equal(r.outcome, 'ambiguous');
  assert.deepEqual(r.candidates.map((c) => c.id), ['a', 'b']);
});
test('window edges are inclusive: -5 s and +120 s in, just outside out', () => {
  assert.equal(run([item('lo', { created_at: sec(-5000) })]).outcome, 'match');
  assert.equal(run([item('hi', { created_at: sec(120_000) })]).outcome, 'match');
  assert.equal(run([item('lo', { created_at: sec(-5001) })]).outcome, 'none');
  assert.equal(run([item('hi', { created_at: sec(120_001) })]).outcome, 'none');
});
test('created_at missing or not a number never matches', () => {
  assert.equal(run([item('a', { created_at: undefined })]).outcome, 'none');
  assert.equal(run([item('a', { created_at: '1800000001' as unknown as number })]).outcome, 'none');
});
test('near-miss decoys on each param are rejected', () => {
  const decoys = [
    item('res', { resolution: '720p' }), item('ratio', { ratio: '9:16' }), item('dur', { duration: 5 }), item('draft', { draft: true }),
  ];
  assert.equal(run(decoys).outcome, 'none');
  assert.equal(run([...decoys, item('real')]).candidates[0].id, 'real');
  assert.equal(run([...decoys, item('real')]).outcome, 'match');
});
test('item without draft field counts as draft=false; draft:true request needs draft:true item', () => {
  const noField = item('a'); delete noField.draft;
  assert.equal(run([noField]).outcome, 'match');
  assert.equal(run([noField], [], { ...P, draft: true }).outcome, 'none');
  assert.equal(run([item('d', { draft: true })], [], { ...P, draft: true }).outcome, 'match');
});
test('undefined request params are not compared (finalize omits duration/ratio)', () => {
  const r = run([item('f', { resolution: '1080p', ratio: '21:9', duration: 7 })], [], { resolution: '1080p', draft: false });
  assert.equal(r.outcome, 'match');
});
test('claimed ids are excluded; claiming the only candidate gives none', () => {
  assert.equal(run([item('a'), item('b')], ['a']).candidates[0].id, 'b');
  assert.equal(run([item('a'), item('b')], ['a']).outcome, 'match');
  assert.equal(run([item('a')], ['a']).outcome, 'none');
  assert.equal(run([item('a'), item('b')], ['a', 'b']).outcome, 'none');
});
test('two identical concurrent submits stay ambiguous unless one is claimed', () => {
  const two = [item('a'), item('b', { created_at: sec(2000) })];
  assert.equal(run(two).outcome, 'ambiguous');
  assert.equal(run(two, ['b']).outcome, 'match');
});
test('paramsFromEntry: draft from purpose, finalize omits ratio/duration', () => {
  const base = { id: 1, task: 'S1.2', kind: 'seedance' as const, status: 'submitted', submittedAt: '2026-11-27T00:00:00Z' };
  assert.deepEqual(paramsFromEntry({ ...base, purpose: 'draft: 480p draft:true', params: { resolution: '480p', duration: 4 } }),
    { resolution: '480p', ratio: '16:9', duration: 4, draft: true });
  assert.deepEqual(paramsFromEntry({ ...base, purpose: 'final: 1080p via draft_task', params: { resolution: '1080p' } }),
    { resolution: '1080p', draft: false });
});
// 7-day validity of plain task IDs (Q-S-4 §2): docs-only, not exercised. A task older than 7 days is gone from the list -> reconcile only covers recent submits.
