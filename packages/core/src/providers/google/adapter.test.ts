// Gemini image adapter: payload goldens and rules (V18-T03; 06 §2.3, GM-1, GM-2). No network.
import { describe, expect, it } from 'vitest';
import type { GeminiClient } from './client';
import { createGeminiImageAdapter, GEMINI_FLASH_SLOTS, GEMINI_PRO_SLOTS, type GeminiRequest } from './adapter';
import { manifest as flash } from './models/gemini-3-1-flash-image';
import { manifest as pro } from './models/gemini-3-pro-image';
import { manifest as nano } from './models/gemini-nano-banana-2-1';
import type { ResolvedRef } from '../types';

const client = {} as GeminiClient;
const ref = (i: number, role?: string): ResolvedRef => ({ kind: 'image', token: `Image ${i}`, mime: 'image/png', url: `data:image/png;base64,QUJD${i}`, ...(role ? { role } : {}) });
const req = (params: Record<string, unknown>, refs: ResolvedRef[] = []): GeminiRequest => ({
  modelId: 'x',
  modes: [],
  params,
  refs: { images: refs.length, videos: 0, audios: 0 },
  prompt: 'A fox on a roof',
  refFiles: refs,
});
const proA = () => createGeminiImageAdapter(pro, client, { slots: GEMINI_PRO_SLOTS });
const flashA = () => createGeminiImageAdapter(flash, client, { slots: GEMINI_FLASH_SLOTS });
const blocks = (a: ReturnType<typeof proA>, r: GeminiRequest) => a.validate(r).filter((i) => i.severity === 'block');

describe('gemini payload goldens', () => {
  it('text-only 16:9 2K on 3 Pro', () => {
    const r = req({ aspectRatio: '16:9', imageSize: '2K' });
    expect(proA().buildPayload(r, [])).toEqual({
      contents: [{ parts: [{ text: 'A fox on a roof' }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: '2K' } },
    });
  });
  it('5 character + 6 object refs on 3 Pro: 11 inline parts after the text, no seed, no thinkingLevel', () => {
    const refs = [...[1, 2, 3, 4, 5].map((i) => ref(i, 'character')), ...[6, 7, 8, 9, 10, 11].map((i) => ref(i))];
    const p = proA().buildPayload(req({ aspectRatio: '1:1', imageSize: '1K' }, refs), refs) as { contents: [{ parts: Array<Record<string, unknown>> }] };
    const parts = p.contents[0].parts;
    expect(parts).toHaveLength(12);
    expect(parts[0]).toEqual({ text: 'A fox on a roof' });
    expect(parts[1]).toEqual({ inlineData: { mimeType: 'image/png', data: 'QUJD1' } });
    expect(parts.slice(1).every((x) => 'inlineData' in x)).toBe(true);
    expect(JSON.stringify(p)).not.toMatch(/seed|thinking/i);
  });
  it('512 on 3.1 Flash', () => {
    const p = flashA().buildPayload(req({ aspectRatio: '1:8', imageSize: '512' }), []) as { generationConfig: { imageConfig: unknown } };
    expect(p.generationConfig.imageConfig).toEqual({ aspectRatio: '1:8', imageSize: '512' });
  });
});

describe('gemini rules', () => {
  it('1:8 blocks on 3 Pro and passes on 3.1 Flash', () => {
    expect(blocks(proA(), req({ aspectRatio: '1:8', imageSize: '1K' })).length).toBeGreaterThan(0);
    expect(blocks(flashA(), req({ aspectRatio: '1:8', imageSize: '1K' }))).toEqual([]);
  });
  it('512 blocks on 3 Pro', () => {
    expect(blocks(proA(), req({ aspectRatio: '1:1', imageSize: '512' })).length).toBeGreaterThan(0);
  });
  it('6 character refs block on 3 Pro (GM-1); 5 pass', () => {
    const six = [1, 2, 3, 4, 5, 6].map((i) => ref(i, 'character'));
    expect(blocks(proA(), req({ aspectRatio: '1:1', imageSize: '1K' }, six)).map((i) => i.ruleId)).toContain('GM-1');
    expect(blocks(proA(), req({ aspectRatio: '1:1', imageSize: '1K' }, six.slice(0, 5)))).toEqual([]);
  });
  it('style refs: 3 pass on 3 Pro, any block on 2.1 (no style slot); no role counts as object', () => {
    const style = [1, 2, 3].map((i) => ref(i, 'style'));
    expect(blocks(proA(), req({ aspectRatio: '1:1', imageSize: '1K' }, style))).toEqual([]);
    const nanoA = createGeminiImageAdapter(nano, client, { slots: GEMINI_FLASH_SLOTS });
    expect(blocks(nanoA, req({ aspectRatio: '1:1', imageSize: '1K' }, style.slice(0, 1))).map((i) => i.ruleId)).toContain('GM-1');
    const sheet = [1, 2, 3, 4, 5, 6, 7].map((i) => ref(i, 'sheet'));
    expect(blocks(proA(), req({ aspectRatio: '1:1', imageSize: '1K' }, sheet)).map((i) => i.ruleId)).toContain('GM-1'); // 7 object > 6
  });
  it('15 refs block (GM-2)', () => {
    const many = Array.from({ length: 15 }, (_, i) => ref(i));
    expect(blocks(flashA(), req({ aspectRatio: '1:1', imageSize: '1K' }, many)).map((i) => i.ruleId)).toContain('GM-2');
  });
});
