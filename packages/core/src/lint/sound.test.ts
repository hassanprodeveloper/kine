import { describe, expect, it } from 'vitest';
import type { SoundPlan } from '@kine/schema';
import { effectiveProfile } from '../director/profiles';
import { soundLint, type SoundLintScene } from './sound';

const plan = (p: Partial<SoundPlan> = {}): SoundPlan => ({ ambience: 'a', foley: [], music: { state: 'none', note: '' }, entries: [], silences: [], transitions: [], isTurn: false, ...p });
const sil = (shotId: string) => ({ shotId, cutOrd: 1, durationSec: 1, reason: '' });
const scene = (id: string, shots: [string, number[]][], p: SoundPlan | null): SoundLintScene => ({ sceneId: id, slugline: id, shots: shots.map(([shotId, cutOrds]) => ({ shotId, cutOrds })), plan: p });
const codes = (r: { code: string }[]) => r.map((f) => f.code);
const short = effectiveProfile('short_film', {});

describe('soundLint', () => {
  it('custom yields only transition_invalid', () => {
    const c = effectiveProfile('custom', {});
    const s = [scene('a', [['s1', [1]], ['s2', [1]], ['s3', [1]]], plan({ transitions: [{ kind: 'j_cut', fromShotId: 's1', toShotId: 's3', leadSec: 1 }] }))];
    expect(codes(soundLint(s, c))).toEqual(['transition_invalid']);
  });
  it('a scene without a plan yields no action_without_sound', () => {
    expect(codes(soundLint([scene('a', [['s1', [1]]], null)], short)).includes('action_without_sound')).toBe(false);
  });
  it('a two-cut shot with one entry yields one finding', () => {
    const r = soundLint([scene('a', [['s1', [1, 2]]], plan({ entries: [{ shotId: 's1', cutOrd: 1, sound: 'x' }], isTurn: true, silences: [sil('s1'), sil('s1')] }))], short);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ code: 'action_without_sound', shotId: 's1', cutOrd: 2 });
  });
  it('counts silences up to the turn', () => {
    const mk = (n: number) => [scene('a', [['s1', []]], plan({ silences: Array.from({ length: n }, () => sil('s1')) })), scene('b', [['s2', []]], plan({ isTurn: true }))];
    expect(soundLint(mk(1), short).map((f) => [f.code, f.sceneId])).toEqual([['few_silences', 'b']]);
    expect(soundLint(mk(2), short)).toEqual([]);
    const none = effectiveProfile('music_video', {});
    expect(codes(soundLint(mk(0), none))).toEqual([]);
  });
  it('no isTurn yields no_turn only when the check applies', () => {
    const s = [scene('a', [['s1', []]], plan())];
    expect(soundLint(s, short)).toMatchObject([{ code: 'no_turn', sceneId: null }]);
    expect(soundLint(s, effectiveProfile('music_video', {}))).toEqual([]);
  });
  it('transitions: adjacent across scenes ok, gap or missing shot invalid', () => {
    const t = (to: string) => plan({ isTurn: true, silences: [sil('a1'), sil('a1')], transitions: [{ kind: 'l_cut', fromShotId: 'a1', toShotId: to, leadSec: 1 }] });
    const mk = (to: string) => [scene('a', [['a1', []]], t(to)), scene('b', [['b1', []], ['b2', []]], null)];
    expect(soundLint(mk('b1'), short)).toEqual([]);
    expect(codes(soundLint(mk('b2'), short))).toEqual(['transition_invalid']);
    expect(codes(soundLint(mk('gone'), short))).toEqual(['transition_invalid']);
  });
  it('an override removing sound_coverage removes that code', () => {
    const p = effectiveProfile('short_film', { checks: short.checks.filter((c) => c !== 'sound_coverage') });
    const s = [scene('a', [['s1', [1]]], plan({ isTurn: true, silences: [sil('s1'), sil('s1')] }))];
    expect(codes(soundLint(s, short))).toEqual(['action_without_sound']);
    expect(soundLint(s, p)).toEqual([]);
  });
});
