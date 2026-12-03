import { ModelManifestSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { checkManifestConsistency } from '../catalog';
import { catalogModules } from '../catalog.module';
import { manifest as seedance } from './byteplus/models/seedance-2-5';
import { manifest as seedream } from './byteplus/models/seedream-5-5';

const shipped = Object.entries(catalogModules).map(
  ([path, mod]) =>
    [
      path,
      typeof mod === 'object' && mod !== null && 'manifest' in mod ? mod.manifest : undefined,
    ] as const,
);

describe('shipped manifests (14 §2)', () => {
  it('ships at least one manifest', () => {
    expect(shipped.length).toBeGreaterThan(0);
  });
  it.each(shipped)('%s parses and is self-consistent', (_path, m) => {
    const parsed = ModelManifestSchema.parse(m);
    expect(checkManifestConsistency(parsed)).toEqual([]);
    expect(parsed.sources.length).toBeGreaterThan(0);
  });
});

describe('checkManifestConsistency', () => {
  it('accepts a documented sentinel option outside min/max (duration -1 = auto)', () => {
    const m = ModelManifestSchema.parse({
      ...seedance,
      params: seedance.params.map((p) => (p.key === 'duration' ? { ...p, default: -1 } : p)),
    });
    expect(checkManifestConsistency(m)).toEqual([]);
  });
  it('rejects an out-of-range default that is not a listed option', () => {
    const m = ModelManifestSchema.parse({
      ...seedance,
      params: seedance.params.map((p) => (p.key === 'duration' ? { ...p, default: 99 } : p)),
    });
    expect(checkManifestConsistency(m)).toEqual([expect.stringContaining('duration')]);
  });
});

describe('seedance-2.5 (06 §1 row 12, §3.1)', () => {
  it('has the documented headline values', () => {
    expect(seedance.id).toBe('seedance-2.5');
    expect(seedance.capabilities.durations).toEqual({
      min: 4,
      max: 30,
      auto: true,
    });
    expect(seedance.capabilities.resolutions).toEqual(['480p', '720p', '1080p', '4k']);
    expect(seedance.capabilities.refs).toMatchObject({
      images: 30,
      videos: 10,
      audios: 10,
      elements: 0,
      total: 50,
    });
    expect(seedance.limits).toMatchObject({
      rpm: 180,
      concurrencyDefault: 3,
      concurrencyMax: 10,
    });
    expect(seedance.limits.byResolution?.['4k']).toEqual({
      rpm: 15,
      concurrency: 1,
    });
    expect(seedance.capabilities.seed.supported).toBe(false);
  });
  it('lists every unconfirmed value in unverified[] (DL-32)', () => {
    expect([...seedance.unverified].sort()).toEqual(
      [
        'status',
        'capabilities.prompt.maxChars',
        'capabilities.seed.supported',
        'capabilities.draft.ttlDays',
        'capabilities.refs.imageTransport',
        'latency',
        'params.return_last_frame',
        'params.execution_expires_after',
      ].sort(),
    );
  });
  it('param keys are unique and rule ids are the 2.5 set', () => {
    const keys = seedance.params.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(seedance.rules.map((r) => r.id)).toEqual([
      'SE-1',
      'SE-2',
      'SE-3',
      'SE-5',
      'SE-6',
      'SE-8',
    ]);
  });
});

describe('seedream-5.5 (06 §1 row 5, §2.2; Q-2-24, Q-2-63)', () => {
  it('ships in the catalog glob next to seedance-2.5', () => {
    expect(shipped.map(([, m]) => (m as { id: string }).id).sort()).toEqual([
      'gemini-3-pro-image',
      'gemini-3.1-flash-image',
      'gemini-nano-banana-2.1',
      'gpt-image-2.5-flare',
      'gpt-image-2.5-sunburst',
      'gpt-image-2.6-flare',
      'gpt-image-2.6-sunburst',
      'kling-3.0',
      'kling-3.0-omni',
      'kling-3.0-turbo',
      'kling-4.0',
      'kling-4.0-flash',
      'kling-o1',
      'minimax-h3',
      'minimax-h3-max',
      'seedance-2.0',
      'seedance-2.0-fast',
      'seedance-2.0-mini',
      'seedance-2.5',
      'seedance-2.5-flash',
      'seedream-5.0-flash',
      'seedream-5.0-lite',
      'seedream-5.0-pro',
      'seedream-5.5',
    ]);
  });
  it('its param defaults satisfy its own rules (14 §2)', () => {
    expect(checkManifestConsistency(ModelManifestSchema.parse(seedream))).toEqual([]);
  });
  it('lists every unconfirmed value in unverified[] (DL-32)', () => {
    expect(seedream.unverified).toEqual(expect.arrayContaining(['status', 'limits.concurrencyDefault', 'limits.concurrencyMax', 'limits.dependsOnAccount', 'capabilities.refs.requestMaxBytes', 'capabilities.prompt.maxChars', 'latency']));
  });
});
