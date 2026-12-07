import { GUIDE_HEADINGS, GUIDE_MAX_WORDS, type FilmBrief } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { wordCount } from '../llm/steps/film-write-guide';
import { templateGuide } from './guide-template';

const brief: FilmBrief = { description: 'A lighthouse keeper finds a letter.', type: 'drama', style: 'anime', aspectRatio: '16:9', tone: ['warm', 'hopeful'], length: 'short' };

describe('templateGuide (DL-97)', () => {
  it('has the six headings in order', () => {
    const md = templateGuide('Lamp', brief);
    const found = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(found).toEqual([...GUIDE_HEADINGS]);
  });
  it('is deterministic and under 800 words', () => {
    expect(templateGuide('Lamp', brief)).toBe(templateGuide('Lamp', brief));
    expect(wordCount(templateGuide('Lamp', { ...brief, description: 'x '.repeat(240) }))).toBeLessThanOrEqual(GUIDE_MAX_WORDS);
  });
  it('uses the style fragment and the brief text', () => {
    const md = templateGuide('Lamp', brief);
    expect(md).toContain('cel shading');
    expect(md).toContain('lighthouse keeper');
  });
  it('includes custom and other text', () => {
    const md = templateGuide('X', { ...brief, type: 'other', typeOther: 'puppet opera', style: 'custom', styleCustom: 'felt and neon' });
    expect(md).toContain('puppet opera');
    expect(md).toContain('felt and neon');
  });
});
