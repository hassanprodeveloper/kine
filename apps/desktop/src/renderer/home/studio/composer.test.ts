import { describe, expect, it } from 'vitest';
import type { CatalogModelsResult } from '@kine/schema';
import { fallbackToast, optionLabel } from './Composer';
import { usableModels } from './useStudio';

const manifest = (id: string, provider: string, modality: 'image' | 'video') =>
  ({
    id,
    provider,
    displayName: id.toUpperCase(),
    modality,
    capabilities: {
      durations: { min: 4, max: 15, auto: false },
      resolutions: ['720p', '1080p'],
      refs: { images: 9, videos: 0, audios: 3 },
      frames: { first: true, last: false },
    },
  }) as unknown as CatalogModelsResult['models'][number];

describe('usableModels (H3)', () => {
  it('keeps only available models and maps them to menu rows', () => {
    const c = {
      models: [manifest('a', 'byteplus', 'video'), manifest('b', 'kling', 'video')],
      availability: [
        { modelId: 'a', provider: 'byteplus', available: true },
        { modelId: 'b', provider: 'kling', available: false },
      ],
      optionSpecs: { a: [] },
    } as unknown as CatalogModelsResult;
    const out = usableModels(c);
    expect(out.map((m) => m.id)).toEqual(['a']);
    expect(out[0]).toMatchObject({ name: 'A', provider: 'BytePlus', type: 'video', sub: 'Video · 15 s · 1080p', limits: { image: 9, audio: 3 }, frames: { first: true, last: false } });
  });
});

describe('usableModels (PV2)', () => {
  it('omits a model switched off even when its provider key is valid', () => {
    const c = {
      models: [manifest('a', 'byteplus', 'video'), manifest('b', 'byteplus', 'video')],
      availability: [
        { modelId: 'a', provider: 'byteplus', available: true },
        { modelId: 'b', provider: 'byteplus', available: false },
      ],
      optionSpecs: { a: [], b: [] },
    } as unknown as CatalogModelsResult;
    expect(usableModels(c).map((m) => m.id)).toEqual(['a']);
  });
});

describe('optionLabel (H2)', () => {
  it('uses the option label, or on/off for a switch', () => {
    expect(optionLabel({ key: 'ar', type: 'enum', label: 'Ratio', default: '16:9', options: [{ value: '16:9', label: '16:9' }] }, '16:9')).toBe('16:9');
    expect(optionLabel({ key: 'audio', type: 'bool', label: 'Audio', default: true }, true)).toBe('Audio on');
  });
});

describe('fallbackToast (H2, A-11)', () => {
  const specs = [
    { key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', options: [{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }] },
  ] as unknown as Parameters<typeof fallbackToast>[0];
  it('names the option and its new value when the old value is unsupported', () => {
    expect(fallbackToast(specs, { resolution: '4k' })).toEqual({ title: 'Resolution 720p' });
  });
  it('is silent when the value is supported or was never set', () => {
    expect(fallbackToast(specs, { resolution: '1080p' })).toBeNull();
    expect(fallbackToast(specs, {})).toBeNull();
  });
});
