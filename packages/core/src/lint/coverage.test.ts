import { describe, expect, it } from 'vitest';
import type { ScenePlan } from '@kine/schema';
import { effectiveProfile, profileFor } from '../director/profiles';
import { coverageLint } from './coverage';

const item = (camera: unknown) => ({ purpose: 'p', framing: 'wide', camera, reason: 'r' });
const mv = (move: string) => item({ kind: 'move', move });
const plan = (coverage: unknown[], sig = false): ScenePlan => ({ intent: 'i', coverage, signatureShot: sig ? { index: 0, reason: 'r' } : null, moveVariety: '' }) as ScenePlan;
const film = profileFor('short_film');

describe('coverageLint', () => {
  it('has no warnings for zero plans', () => {
    expect(coverageLint([], film, [{ sequenceId: null, plans: [] }])).toEqual({ distinctMoves: 0, minDistinctMoves: 4, warnings: [] });
  });
  it('warns few_moves with 2 distinct moves and min 4', () => {
    const r = coverageLint([plan([mv('orbit'), mv('orbit'), mv('tracking')], true)], film, [{ sequenceId: null, plans: [0] }]);
    expect(r.distinctMoves).toBe(2);
    expect(r.warnings).toEqual([{ code: 'few_moves', sequenceId: null, message: 'The film uses 2 camera moves; this video type suggests at least 4.' }]);
  });
  it('counts static-only plans as 0 moves', () => {
    const r = coverageLint([plan([item({ kind: 'static' })], true)], film, [{ sequenceId: null, plans: [0] }]);
    expect(r.distinctMoves).toBe(0);
    expect(r.warnings.map((w) => w.code)).toEqual(['few_moves']);
  });
  it('warns no_hero until a plan has a signature', () => {
    const seq = [{ sequenceId: null, plans: [0] }];
    expect(coverageLint([plan([mv('orbit')])], film, seq).warnings.map((w) => w.code)).toContain('no_hero');
    expect(coverageLint([plan([mv('orbit')], true)], film, seq).warnings.map((w) => w.code)).not.toContain('no_hero');
  });
  it('custom runs no checks', () => {
    const r = coverageLint([plan([mv('orbit')])], profileFor('custom'), [{ sequenceId: null, plans: [0] }]);
    expect(r).toEqual({ distinctMoves: 1, minDistinctMoves: null, warnings: [] });
  });
  it('an override clears few_moves', () => {
    const p = effectiveProfile('short_film', { pacing: { minDistinctMoves: 1 } });
    expect(coverageLint([plan([mv('orbit')], true)], p, [{ sequenceId: null, plans: [0] }]).warnings).toEqual([]);
  });
});
