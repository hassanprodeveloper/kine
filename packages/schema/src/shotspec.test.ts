import { describe, expect, it } from 'vitest';
import { cutsTilingProblem, PromptLintIssueSchema, ShotCutInputSchema, ShotCutSchema, ShotSpecSchema } from './shotspec';

const spec = {
  subjectAction: 'Ana lights a lantern.', shotSize: 'MS', cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null,
  environment: null, dialogue: [], sound: null, durationSec: 4, references: [], continuityNotes: null, negative: null,
};
describe('ShotSpecSchema (05 §5)', () => {
  it('accepts a full spec and is closed', () => {
    expect(ShotSpecSchema.safeParse(spec).success).toBe(true);
    expect(ShotSpecSchema.safeParse({ ...spec, extra: 1 }).success).toBe(false);
  });
  it('rejects an unknown shot size and a ref role', () => {
    expect(ShotSpecSchema.safeParse({ ...spec, shotSize: 'XL' }).success).toBe(false);
    expect(ShotSpecSchema.safeParse({ ...spec, references: [{ role: 'x', subjectId: null, lookId: null, assetId: null, purpose: null }] }).success).toBe(false);
  });
});

describe('cutsTilingProblem and ShotCutSchema (DL-105 (2))', () => {
  const cut = (ord: number, startSec: number, endSec: number) => ({ ord, startSec, endSec });
  it('accepts a tiling', () => {
    expect(cutsTilingProblem([cut(1, 0, 3), cut(2, 3, 5)])).toBeNull();
    expect(cutsTilingProblem([cut(1, 0, 0.1 + 0.2), cut(2, 0.3, 5)])).toBeNull();
  });
  it('refuses empty, gap, overlap, non-zero start, ord out of order and a non-positive cut', () => {
    expect(cutsTilingProblem([])).toEqual(expect.any(String));
    expect(cutsTilingProblem([cut(1, 0, 3), cut(2, 3.5, 5)])).toEqual(expect.any(String));
    expect(cutsTilingProblem([cut(1, 0, 3), cut(2, 2, 5)])).toEqual(expect.any(String));
    expect(cutsTilingProblem([cut(1, 1, 3)])).toEqual(expect.any(String));
    expect(cutsTilingProblem([cut(2, 0, 3), cut(1, 3, 5)])).toEqual(expect.any(String));
    expect(cutsTilingProblem([cut(1, 0, 0)])).toEqual(expect.any(String));
  });
  it('ShotCutSchema is closed and checks endSec > startSec', () => {
    const c = { ord: 1, startSec: 0, endSec: 3, framing: 'MS', angle: null, move: null, action: 'A', dialogue: null, refs: [] };
    expect(ShotCutSchema.safeParse(c).success).toBe(true);
    expect(ShotCutInputSchema.safeParse({ ...c, endSec: 0 }).success).toBe(false);
    expect(ShotCutSchema.safeParse({ ...c, action: '' }).success).toBe(false);
    expect(ShotCutSchema.safeParse({ ...c, ord: 0 }).success).toBe(false);
    expect(ShotCutSchema.safeParse({ ...c, id: 'x' }).success).toBe(false);
  });
});

describe('PromptLintIssueSchema', () => {
  it('accepts an issue and rejects an unknown code or extra key', () => {
    const ok = { code: 'vague_word', severity: 'warn', message: 'm', match: 'nice' };
    expect(PromptLintIssueSchema.safeParse(ok).success).toBe(true);
    expect(PromptLintIssueSchema.safeParse({ ...ok, match: null }).success).toBe(true);
    expect(PromptLintIssueSchema.safeParse({ ...ok, code: 'x' }).success).toBe(false);
    expect(PromptLintIssueSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});
