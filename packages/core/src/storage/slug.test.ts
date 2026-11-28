import { describe, expect, it } from 'vitest';
import { fitSlugToRoot, slugify, uniqueSlug, MAX_ABS_PATH, MAX_SLUG } from './slug';

describe('slugify (10 §2)', () => {
  it.each([
    ['My Film', 'my-film'],
    ['  --Hello,   World!!  ', 'hello-world'],
    ['Café Déjà Vu', 'cafe-deja-vu'],
    ['Ångström Ünïcode', 'angstrom-unicode'],
    ['日本語', 'untitled'],
    ['', 'untitled'],
    ['---', 'untitled'],
    ['a__b..c', 'a-b-c'],
    ['UPPER_case 123', 'upper-case-123'],
  ])('%j -> %j', (input, out) => expect(slugify(input)).toBe(out));

  it('caps at 40 chars without a trailing dash', () => {
    const s = slugify('a'.repeat(39) + ' ' + 'b'.repeat(20));
    expect(s.length).toBeLessThanOrEqual(MAX_SLUG);
    expect(s.endsWith('-')).toBe(false);
    expect(slugify('x'.repeat(100))).toBe('x'.repeat(40));
  });

  it.each(['con', 'PRN', 'aux', 'nul', 'com1', 'COM9', 'lpt1', 'lpt9'])('reserved %s gets -x', (n) => {
    expect(slugify(n)).toBe(`${n.toLowerCase()}-x`);
  });

  it('does not touch near-reserved names', () => {
    expect(slugify('com10')).toBe('com10');
    expect(slugify('console')).toBe('console');
  });
});

describe('uniqueSlug', () => {
  it('returns the base when free', () => expect(uniqueSlug('film', [])).toBe('film'));
  it('appends -2, -3 on collisions', () => {
    expect(uniqueSlug('film', ['film'])).toBe('film-2');
    expect(uniqueSlug('film', ['film', 'film-2'])).toBe('film-3');
  });
  it('is case-insensitive', () => {
    expect(uniqueSlug('film', ['FILM'])).toBe('film-2');
    expect(uniqueSlug('film', ['Film', 'FILM-2'])).toBe('film-3');
  });
  it('keeps the whole slug within 40 chars', () => {
    const base = 'x'.repeat(40);
    const out = uniqueSlug(base, [base]);
    expect(out).toBe('x'.repeat(38) + '-2');
    expect(out.length).toBe(40);
  });
});

describe('fitSlugToRoot (absolute path < 200)', () => {
  it('leaves a short path alone', () => {
    expect(fitSlugToRoot('/tmp/projects', 'film')).toEqual({ slug: 'film', shortened: false });
  });
  it('shortens the slug so the project path stays under the limit', () => {
    const root = '/' + 'r'.repeat(170);
    const r = fitSlugToRoot(root, 'a'.repeat(40));
    expect(r.shortened).toBe(true);
    expect(root.length + 1 + r.slug.length).toBeLessThan(MAX_ABS_PATH);
    expect(r.slug).toBe('a'.repeat(r.slug.length));
  });
  it('returns slug "" when even one char does not fit', () => {
    const root = '/' + 'r'.repeat(210);
    expect(fitSlugToRoot(root, 'film').slug).toBe('');
  });
});
