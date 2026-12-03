import { PromptLintIssueSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { FormattedPrompt } from '../providers/types';
import data from './data/prompt.en.json';
import { lintPrompt, PromptLintDataSchema, type PromptLintContext } from './prompt';

const ctx = (over: Partial<PromptLintContext> = {}): PromptLintContext => ({
  manifest: { capabilities: { prompt: { maxChars: 100, recommendedChars: 50, refSyntax: 'image_n_text' } } } as never,
  refs: [],
  ...over,
});
const fp = (prompt: string, tokens: string[] = []): FormattedPrompt => ({
  prompt, chars: prompt.length, truncatedFields: [], refsOrdered: tokens.map((token) => ({ kind: 'image', token })),
});
const codes = (f: FormattedPrompt, c = ctx()) => lintPrompt(f, c).map((i) => i.code);

describe('lintPrompt', () => {
  it('too_long: error above max, warn above recommended, none below', () => {
    expect(lintPrompt(fp('x'.repeat(101)), ctx()).find((i) => i.code === 'too_long')?.severity).toBe('error');
    expect(lintPrompt(fp('x'.repeat(60)), ctx()).find((i) => i.code === 'too_long')?.severity).toBe('warn');
    expect(codes(fp('x'.repeat(40)))).not.toContain('too_long');
  });
  it('contradiction: whole words, case-insensitive; not for substrings', () => {
    const hit = lintPrompt(fp('A Night scene by day.'), ctx());
    expect(hit.filter((i) => i.code === 'contradiction')).toHaveLength(1);
    expect(hit[0]?.severity).toBe('warn');
    expect(codes(fp('A nightly walk by day.'))).not.toContain('contradiction');
  });
  it('contradiction: a pair split across two cuts does not fire; in one cut it does', () => {
    expect(codes(fp('0–2s: a day scene.\n4–6s: a night scene.'))).not.toContain('contradiction');
    expect(codes(fp('0–2s: day and night.\n2–4s: calm.'))).toContain('contradiction');
  });
  it('unowned_ref: error for a token with no refsOrdered entry', () => {
    const bad = lintPrompt(fp('Image 2 walks.', ['Image 1']), ctx());
    expect(bad.find((i) => i.code === 'unowned_ref')).toMatchObject({ severity: 'error', match: 'Image 2' });
    expect(codes(fp('Image 1 walks.', ['Image 1']))).not.toContain('unowned_ref');
  });
  it('unowned_ref: warn for an owned role without ownership sentence; skipped for refSyntax none', () => {
    const refs = [{ role: 'character', subjectId: null, name: 'Ana', ref: { kind: 'image' } }] as never;
    const c = ctx({ refs });
    expect(lintPrompt(fp('Image 1 walks.', ['Image 1']), c).find((i) => i.code === 'unowned_ref')?.severity).toBe('warn');
    expect(codes(fp('The person in Image 1 is Ana. Image 1 walks.', ['Image 1']), c)).not.toContain('unowned_ref');
    const none = ctx({ refs, manifest: { capabilities: { prompt: { maxChars: 100, refSyntax: 'none' } } } as never });
    expect(codes(fp('Image 9 walks.'), none)).not.toContain('unowned_ref');
  });
  it('vague_word: whole word only, match is the word', () => {
    const v = lintPrompt(fp('A beautiful, very quiet room.'), ctx());
    expect(v.filter((i) => i.code === 'vague_word').map((i) => i.match)).toEqual(['beautiful', 'very']);
    expect(codes(fp('A niceness remains.'))).not.toContain('vague_word');
  });
  it('sorts by severity then position and is deterministic', () => {
    const f = fp('nice ' + 'x'.repeat(120));
    const a = lintPrompt(f, ctx());
    expect(a[0]?.severity).toBe('error');
    expect(lintPrompt(f, ctx())).toEqual(a);
    a.forEach((i) => expect(PromptLintIssueSchema.safeParse(i).success).toBe(true));
  });
});

describe('prompt.en.json', () => {
  it('parses, meets minimum sizes, has no duplicates or case twins', () => {
    const d = PromptLintDataSchema.parse(data);
    expect(d.contradictions.length).toBeGreaterThanOrEqual(10);
    expect(d.vague.length).toBeGreaterThanOrEqual(15);
    const v = d.vague.map((w) => w.toLowerCase());
    expect(new Set(v).size).toBe(v.length);
    const pairs = d.contradictions.map(([a, b]) => [a.toLowerCase(), b.toLowerCase()].sort().join('|'));
    expect(new Set(pairs).size).toBe(pairs.length);
    d.vague.concat(...d.contradictions).forEach((w) => expect(w).toBe(w.toLowerCase()));
  });
});
