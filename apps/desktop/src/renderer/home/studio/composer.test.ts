import { describe, expect, it } from 'vitest';
import type { CatalogModelsResult } from '@kine/schema';
import { optionLabel } from './Composer';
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

describe('optionLabel (H2)', () => {
  it('uses the option label, or on/off for a switch', () => {
    expect(optionLabel({ key: 'ar', type: 'enum', label: 'Ratio', default: '16:9', options: [{ value: '16:9', label: '16:9' }] }, '16:9')).toBe('16:9');
    expect(optionLabel({ key: 'audio', type: 'bool', label: 'Audio', default: true }, true)).toBe('Audio on');
  });
});
