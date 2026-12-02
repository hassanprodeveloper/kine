// DL-93 (1): which video model a shot generates with.
import type { ModelManifest } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { KineErrorException } from '../errors';
import { resolveVideoModel } from './video-model';

const m = (id: string, modality: 'video' | 'image' = 'video'): ModelManifest => ({ id, modality, displayName: `Name ${id}` }) as ModelManifest;
const all = [m('img-1', 'image'), m('v-a'), m('v-b'), m('v-c')];
const catalog = { models: () => all, get: (id: string) => all.find((x) => x.id === id) };
const usable = new Set(['img-1', 'v-a', 'v-b', 'v-c']);
const base = { shotModelId: null, projectDefault: null, appDefault: null, catalog, usable };

const fails = (over: Partial<Parameters<typeof resolveVideoModel>[0]>): string => {
  try {
    resolveVideoModel({ ...base, ...over });
  } catch (e) {
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe('model_unavailable');
    return (e as KineErrorException).kine.message;
  }
  throw new Error('did not throw');
};

describe('resolveVideoModel (DL-93)', () => {
  it('the shot model wins', () => expect(resolveVideoModel({ ...base, shotModelId: 'v-c', projectDefault: 'v-b', appDefault: 'v-a' }).id).toBe('v-c'));
  it('film default when the shot has none', () => expect(resolveVideoModel({ ...base, projectDefault: 'v-b', appDefault: 'v-a' }).id).toBe('v-b'));
  it('app default next', () => expect(resolveVideoModel({ ...base, appDefault: 'v-c' }).id).toBe('v-c'));
  it('else the first usable video manifest in catalog order', () => expect(resolveVideoModel({ ...base, usable: new Set(['v-b', 'v-c']) }).id).toBe('v-b'));
  it('an unusable or unknown default is skipped', () => {
    expect(resolveVideoModel({ ...base, projectDefault: 'nope', appDefault: 'v-c', usable: new Set(['v-c']) }).id).toBe('v-c');
    expect(resolveVideoModel({ ...base, projectDefault: 'v-a', appDefault: 'v-b', usable: new Set(['v-c']) }).id).toBe('v-c');
  });
  it('an image model as a default is skipped', () => expect(resolveVideoModel({ ...base, projectDefault: 'img-1' }).id).toBe('v-a'));
  it('an unusable shot model throws', () => expect(fails({ shotModelId: 'v-a', usable: new Set(['v-b']) })).toBe('Name v-a is not available. Choose another model.'));
  it('an unknown shot model throws, named by id', () => expect(fails({ shotModelId: 'nope' })).toBe('nope is not available. Choose another model.'));
  it('nothing usable throws', () => expect(fails({ usable: new Set(['img-1']) })).toBe('No video model is available. Add a video provider in Providers.'));
  it('image manifests are never chosen', () => expect(fails({ catalog: { models: () => [m('img-1', 'image')], get: (id) => (id === 'img-1' ? m('img-1', 'image') : undefined) } })).toContain('No video model'));
});
