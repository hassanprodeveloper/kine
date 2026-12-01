import { describe, expect, it } from 'vitest';
import { CondSchema, ModelManifestSchema, ParamSpecSchema, RuleSchema } from './manifest';
import { querySchemas } from './queries';

const minimal = {
  id: 'm',
  provider: 'byteplus',
  providerModelId: 'p',
  endpoint: '/x',
  displayName: 'M',
  family: 'f',
  modality: 'video',
  status: 'ga',
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: { min: 4, max: 30, auto: true },
    resolutions: ['720p'],
    aspectRatios: ['16:9'],
    refs: {
      images: 1,
      videos: 0,
      audios: 0,
      elements: 0,
      total: null,
      imageMaxBytes: 1,
      requestMaxBytes: null,
      videoTransport: 'none',
      imageTransport: 'data_uri',
    },
    frames: { first: true, last: false, lastOnly: false },
    mutuallyExclusiveModes: [],
    nativeAudio: 'none',
    draft: { kind: 'none' },
    seed: { supported: false },
    negativePrompt: 'none',
    prompt: { maxChars: 10, refSyntax: 'none' },
    identity: { kind: 'none' },
    variants: { max: 1 },
    lastFrameOutput: false,
  },
  limits: {
    rpm: null,
    concurrencyDefault: 1,
    concurrencyMax: null,
    dependsOnAccount: true,
  },
  latency: { baseSec: 1, perOutputSec: 1, byResolution: { '720p': 1 } },
  params: [],
  rules: [],
  customForm: null,
  sources: ['https://example.com/doc'],
  unverified: [],
};

describe('ModelManifestSchema', () => {
  it('round-trips a minimal manifest', () => {
    const parsed = ModelManifestSchema.parse(minimal);
    expect(ModelManifestSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });
  it('rejects unknown keys, bad provider and bad source URLs', () => {
    expect(() => ModelManifestSchema.parse({ ...minimal, extra: 1 })).toThrow();
    expect(() => ModelManifestSchema.parse({ ...minimal, provider: 'nope' })).toThrow();
    expect(() => ModelManifestSchema.parse({ ...minimal, sources: ['not a url'] })).toThrow();
  });
});

describe('CondSchema', () => {
  it.each([
    { param: 'ratio', eq: 'adaptive' },
    { param: 'resolution', in: ['480p', '720p'] },
    { param: 'duration', gt: 3, lt: 31 },
    { mode: 'first_frame' },
    { refs: 'images', gt: 0 },
    { refs: 'audios', eq: 2 },
    { all: [{ mode: 'references' }, { refs: 'videos', gt: 0 }] },
    { any: [{ mode: 'first_frame' }, { mode: 'first_last' }] },
    { not: { any: [{ all: [{ param: 'draft', eq: true }] }] } },
  ])('accepts %j', (c) => {
    expect(CondSchema.parse(c)).toEqual(c);
  });
  it.each([{ mode: 'bogus' }, { refs: 'elements' }, { all: [{ mode: 'nope' }] }, {}, { param: 1 }])(
    'rejects %j',
    (c) => {
      expect(CondSchema.safeParse(c).success).toBe(false);
    },
  );
});

describe('RuleSchema / ParamSpecSchema', () => {
  it('parses require, forbid and set rules', () => {
    for (const r of [
      {
        id: 'a',
        if: { mode: 'first_frame' },
        require: { param: 'ratio', eq: 'adaptive' },
      },
      { id: 'b', if: { mode: 'references' }, forbid: { mode: 'first_frame' } },
      { id: 'c', if: { mode: 'first_frame' }, set: { ratio: 'adaptive' } },
    ]) {
      expect(RuleSchema.parse({ ...r, severity: 'warn', message: 'm' }).id).toBe(r.id);
    }
    const base = {
      id: 'x',
      if: { mode: 'first_frame' },
      severity: 'warn',
      message: 'm',
    };
    expect(RuleSchema.safeParse(base).success).toBe(false); // none of require/forbid/set
    expect(
      RuleSchema.safeParse({
        ...base,
        require: { mode: 'references' },
        set: { a: 1 },
      }).success,
    ).toBe(false); // more than one
    expect(
      RuleSchema.safeParse({
        id: 'x',
        if: { mode: 'references' },
        severity: 'info',
        message: 'm',
      }).success,
    ).toBe(false);
  });
  it('parses a param with showWhen', () => {
    const p = ParamSpecSchema.parse({
      key: 'k',
      type: 'enum',
      label: 'K',
      default: 'a',
      providerField: 'k',
      options: [{ value: 'a', label: 'A' }],
      showWhen: { mode: 'references' },
      group: 'advanced',
    });
    expect(p.key).toBe('k');
  });
});

describe('catalog.models query schema', () => {
  it('is registered with a models result', () => {
    const def = querySchemas['catalog.models'];
    expect(def).toBeDefined();
    expect(def?.result.parse({ models: [minimal], availability: [], optionSpecs: {} })).toBeTruthy();
  });
});
