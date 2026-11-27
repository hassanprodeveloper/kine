import type { Cond, ModelManifest } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { manifest as seedance } from './byteplus/models/seedance-2-5';
import { defaultRequest, evalCond, evaluateRules } from './rules';
import type { GenerationRequest } from './types';

const req = (o: Partial<GenerationRequest> = {}): GenerationRequest => ({
  ...defaultRequest(seedance),
  ...o,
});

describe('evalCond', () => {
  const r = req({
    modes: ['first_frame'],
    params: { ratio: '16:9', duration: 10, draft: false },
    refs: { images: 2, videos: 0, audios: 1 },
  });
  const t: Array<[Cond, boolean]> = [
    [{ param: 'ratio', eq: '16:9' }, true],
    [{ param: 'ratio', eq: '1:1' }, false],
    [{ param: 'ratio', in: ['1:1', '16:9'] }, true],
    [{ param: 'ratio', in: ['1:1'] }, false],
    [{ param: 'duration', gt: 9 }, true],
    [{ param: 'duration', gt: 10 }, false],
    [{ param: 'duration', lt: 11 }, true],
    [{ param: 'duration', gt: 4, lt: 11 }, true],
    [{ param: 'draft', eq: false }, true],
    [{ param: 'missing', eq: 1 }, false],
    [{ param: 'ratio' }, true],
    [{ mode: 'first_frame' }, true],
    [{ mode: 'references' }, false],
    [{ refs: 'images', gt: 1 }, true],
    [{ refs: 'images', gt: 2 }, false],
    [{ refs: 'audios', eq: 1 }, true],
    [{ refs: 'videos', eq: 1 }, false],
    [{ refs: 'videos' }, false],
    [{ all: [{ mode: 'first_frame' }, { refs: 'images', gt: 0 }] }, true],
    [{ all: [{ mode: 'first_frame' }, { mode: 'references' }] }, false],
    [{ any: [{ mode: 'references' }, { mode: 'first_frame' }] }, true],
    [{ any: [] }, false],
    [{ not: { mode: 'references' } }, true],
  ];
  it.each(t)('%j -> %s', (c, expected) => {
    expect(evalCond(c, r)).toBe(expected);
  });
});

describe('evaluateRules on Seedance 2.5', () => {
  it('has no issues for the default request', () => {
    expect(evaluateRules(seedance, req())).toEqual([]);
  });
  it('SE-2 sets ratio=adaptive in frame modes (DL-34, Q-1-54), no block', () => {
    for (const mode of ['first_frame', 'first_last'] as const) {
      const issues = evaluateRules(seedance, req({ modes: [mode] }));
      expect(issues).toEqual([
        expect.objectContaining({
          ruleId: 'SE-2',
          severity: 'warn',
          set: { ratio: 'adaptive' },
        }),
      ]);
      expect(issues.some((i) => i.severity === 'block')).toBe(false);
    }
  });
  it('SE-2 is silent when ratio is already adaptive', () => {
    const r = req({
      modes: ['first_frame'],
      params: { ...defaultRequest(seedance).params, ratio: 'adaptive' },
    });
    expect(evaluateRules(seedance, r)).toEqual([]);
  });
  it('SE-3 blocks draft with 720p, passes draft at 480p', () => {
    const p = defaultRequest(seedance).params;
    const bad = evaluateRules(seedance, req({ params: { ...p, draft: true, resolution: '720p' } }));
    expect(bad).toEqual([expect.objectContaining({ ruleId: 'SE-3', severity: 'block' })]);
    expect(
      evaluateRules(seedance, req({ params: { ...p, draft: true, resolution: '480p' } })),
    ).toEqual([]);
  });
  it('SE-1 blocks references mixed with frames', () => {
    const issues = evaluateRules(seedance, req({ modes: ['references', 'first_frame'] }));
    expect(issues.map((i) => i.ruleId)).toContain('SE-1');
    expect(issues.find((i) => i.ruleId === 'SE-1')?.severity).toBe('block');
  });
  it.each([
    ['SE-5', { images: 0, videos: 11, audios: 0 }],
    ['SE-6', { images: 0, videos: 0, audios: 11 }],
    ['SE-8', { images: 31, videos: 0, audios: 0 }],
  ])('%s blocks above the count limit', (id, refs) => {
    const issues = evaluateRules(seedance, req({ modes: ['references'], refs }));
    expect(issues.find((i) => i.ruleId === id)?.severity).toBe('block');
  });
  it('ref counts at the limit pass', () => {
    expect(
      evaluateRules(
        seedance,
        req({
          modes: ['references'],
          refs: { images: 30, videos: 10, audios: 10 },
        }),
      ),
    ).toEqual([]);
  });
});

describe('rule semantics', () => {
  const m = (rules: ModelManifest['rules']): ModelManifest => ({
    ...seedance,
    rules,
  });
  it('forbid raises when the forbid cond holds; require raises when it fails', () => {
    const rs = m([
      {
        id: 'F',
        if: { mode: 'references' },
        forbid: { param: 'draft', eq: true },
        severity: 'block',
        message: 'f',
      },
      {
        id: 'R',
        if: { mode: 'references' },
        require: { param: 'draft', eq: true },
        severity: 'warn',
        message: 'r',
      },
    ]);
    const base = defaultRequest(rs);
    expect(evaluateRules(rs, { ...base, modes: ['references'] }).map((i) => i.ruleId)).toEqual([
      'R',
    ]);
    expect(
      evaluateRules(rs, {
        ...base,
        modes: ['references'],
        params: { ...base.params, draft: true },
      }).map((i) => i.ruleId),
    ).toEqual(['F']);
    expect(evaluateRules(rs, base)).toEqual([]);
  });
});
