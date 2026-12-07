import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PACK_MAX_CUTS, packLimitsOf } from './limits';
import { packShots, type PackLimits, type PackUnit } from './pack';

const L: PackLimits = { maxDurationSec: 15, minDurationSec: null, allowed: null, maxCuts: 4 };
const u = (id: string, d: number, o: Partial<PackUnit> = {}): PackUnit => ({
  id,
  durationSec: d,
  cuts: 1,
  modelKey: 'm',
  fixed: false,
  ...o,
});
const ids = (g: { unitIds: string[] }[]) => g.map((x) => x.unitIds.join(','));

describe('packShots examples', () => {
  it('5+5+5 with max 15 is one group', () => {
    expect(ids(packShots([u('a', 5), u('b', 5), u('c', 5)], L))).toEqual(['a,b,c']);
  });
  it('5+5+6 is two groups', () => {
    expect(ids(packShots([u('a', 5), u('b', 5), u('c', 6)], L))).toEqual(['a,b', 'c']);
  });
  it('a fixed unit splits neighbours and is flagged', () => {
    const g = packShots([u('a', 2), u('b', 2, { fixed: true }), u('c', 2)], L);
    expect(ids(g)).toEqual(['a', 'b', 'c']);
    expect(g[1]!.flags).toContain('fixed');
  });
  it('a model change is a boundary', () => {
    expect(ids(packShots([u('a', 2), u('b', 2, { modelKey: 'x' })], L))).toEqual(['a', 'b']);
  });
  it('flags too_long', () => {
    expect(packShots([u('a', 20)], L)[0]!.flags).toContain('too_long');
  });
  it('flags too_short', () => {
    expect(packShots([u('a', 2)], { ...L, minDurationSec: 4 })[0]!.flags).toContain('too_short');
  });
  it('flags duration_not_allowed', () => {
    const g = packShots([u('a', 5)], { ...L, allowed: [4, 8] });
    expect(g[0]!.flags).toContain('duration_not_allowed');
    expect(packShots([u('a', 4)], { ...L, allowed: [4, 8] })[0]!.flags).toEqual([]);
  });
  it('null max uses only the cut cap', () => {
    const g = packShots([u('a', 99), u('b', 99), u('c', 99)], { ...L, maxDurationSec: null });
    expect(ids(g)).toEqual(['a,b,c']);
  });
  it('5 one-cut 2 s units with cap 4 give 4 and 1', () => {
    const us = ['a', 'b', 'c', 'd', 'e'].map((i) => u(i, 2));
    expect(ids(packShots(us, L))).toEqual(['a,b,c,d', 'e']);
  });
  it('limitsOf reads manifest durations', () => {
    const m = { capabilities: { durations: { min: 4, max: 15, auto: false } } } as never;
    expect(packLimitsOf(m)).toEqual({
      maxDurationSec: 15,
      minDurationSec: 4,
      allowed: null,
      maxCuts: PACK_MAX_CUTS,
    });
    expect(packLimitsOf({ capabilities: { durations: null } } as never).maxDurationSec).toBeNull();
  });
});

const unitsArb = (maxLen: number) =>
  fc
    .array(
      fc.record({
        durationSec: fc.integer({ min: 1, max: 20 }),
        cuts: fc.integer({ min: 1, max: 3 }),
        modelKey: fc.constantFrom('m', 'n'),
        fixed: fc.boolean(),
      }),
      { maxLength: maxLen },
    )
    .map((a) => a.map((x, i) => ({ ...x, id: `u${i}` })));
const limitsArb = fc.record({
  maxDurationSec: fc.option(fc.integer({ min: 3, max: 20 }), { nil: null }),
  minDurationSec: fc.option(fc.integer({ min: 1, max: 5 }), { nil: null }),
  allowed: fc.option(fc.array(fc.integer({ min: 1, max: 20 }), { maxLength: 4 }), { nil: null }),
  maxCuts: fc.integer({ min: 1, max: 5 }),
});

function brute(us: PackUnit[], l: PackLimits): number {
  const n = us.length;
  const ok = (i: number, j: number): boolean => {
    const s = us.slice(i, j);
    if (s.length === 1) return true;
    if (s.some((x) => x.fixed || x.modelKey !== s[0]!.modelKey)) return false;
    const d = s.reduce((a, x) => a + x.durationSec, 0);
    const c = s.reduce((a, x) => a + x.cuts, 0);
    return c <= l.maxCuts && (l.maxDurationSec === null || d <= l.maxDurationSec + 1e-9);
  };
  const best: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = 0; i < j; i++) if (ok(i, j)) best[j] = Math.min(best[j]!, best[i]! + 1);
  }
  return best[n]!;
}

describe('packShots properties', () => {
  it('keeps order, caps, purity and determinism', () => {
    fc.assert(
      fc.property(unitsArb(12), limitsArb, (us, l) => {
        const g = packShots(us, l);
        expect(g.flatMap((x) => x.unitIds)).toEqual(us.map((x) => x.id));
        expect(packShots(us, l)).toEqual(g);
        for (const grp of g) {
          const members = us.filter((x) => grp.unitIds.includes(x.id));
          expect(new Set(members.map((m) => m.modelKey)).size).toBe(1);
          if (members.some((m) => m.fixed)) expect(members.length).toBe(1);
          if (!grp.flags.includes('too_long') && !grp.flags.includes('fixed')) {
            if (l.maxDurationSec !== null) {
              expect(grp.durationSec).toBeLessThanOrEqual(l.maxDurationSec + 1e-9);
            }
          }
          if (members.length > 1) expect(grp.cuts).toBeLessThanOrEqual(l.maxCuts);
        }
      }),
    );
  });
  it('matches brute-force minimum for up to 8 units', () => {
    fc.assert(
      fc.property(unitsArb(8), limitsArb, (us, l) => {
        expect(packShots(us, l).length).toBe(brute(us, l));
      }),
    );
  });
});
