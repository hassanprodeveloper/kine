import type { EditorEffect } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { effectDefinitions } from './definitions';
import { blurSigma, canvasFilter } from './passes';

const blur = (id: string, intensity: number, enabled = true): EditorEffect => ({ id, type: 'blur', params: { intensity }, enabled });

describe('blur definition', () => {
  it('is named Blur with intensity 0..100 step 1 default 15', () => {
    expect(effectDefinitions.blur).toMatchObject({ type: 'blur', name: 'Blur', params: [{ key: 'intensity', min: 0, max: 100, step: 1, default: 15 }] });
  });
});

describe('blurSigma', () => {
  it('is intensity / 5 at the 1080 reference and scales with stage height', () => {
    expect(blurSigma(15, 1080)).toBe(3);
    expect(blurSigma(15, 720)).toBe(2);
    expect(blurSigma(100, 540)).toBe(10);
    expect(blurSigma(0, 720)).toBe(0);
  });
});

describe('canvasFilter', () => {
  it('lists enabled effects in order', () => {
    expect(canvasFilter([blur('a', 15), blur('b', 50)], 720)).toBe('blur(2px) blur(6.667px)');
  });
  it('skips disabled effects and gives none when nothing remains', () => {
    expect(canvasFilter([blur('a', 15, false), blur('b', 50)], 1080)).toBe('blur(10px)');
    expect(canvasFilter([blur('a', 15, false)], 1080)).toBe('none');
    expect(canvasFilter([], 1080)).toBe('none');
    expect(canvasFilter(undefined, 1080)).toBe('none');
  });
});
