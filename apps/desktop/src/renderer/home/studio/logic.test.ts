import { describe, expect, it } from 'vitest';
import { groupByProvider, matchesFilter, modelForType, refsCounter, setTag, tagChoices } from './logic';
import type { GenItem, StudioModel, StudioRef } from './types';

const m = (id: string, provider: string, type: 'image' | 'video', first = false, last = false): StudioModel => ({
  id, name: id, provider, type, sub: '', frames: { first, last }, limits: { image: 9, video: 3 }, options: [],
});
const MODELS = [m('sd', 'BytePlus', 'video', true, true), m('sr', 'BytePlus', 'image'), m('kl', 'Kling', 'video', true, true), m('hl', 'MiniMax', 'video', true)];

describe('home studio logic', () => {
  it('groups only the selected type by provider', () => {
    expect(groupByProvider(MODELS, 'video').map((g) => [g.provider, g.models.map((x) => x.id)])).toEqual([
      ['BytePlus', ['sd']], ['Kling', ['kl']], ['MiniMax', ['hl']],
    ]);
  });

  it('H1 keeps a matching selection, else picks the first model of the type, else none', () => {
    expect(modelForType(MODELS, 'kl', 'video')).toBe('kl');
    expect(modelForType(MODELS, 'kl', 'image')).toBe('sr');
    expect(modelForType(MODELS.filter((x) => x.type === 'video'), 'kl', 'image')).toBeNull();
  });

  it('H5 offers frame tags only when supported', () => {
    expect(tagChoices(MODELS[0])).toEqual(['first', 'last', 'ref']);
    expect(tagChoices(MODELS[3])).toEqual(['first', 'ref']);
    expect(tagChoices(MODELS[1])).toEqual(['ref']);
  });

  it('H5 moves a frame tag that is chosen again', () => {
    const refs: StudioRef[] = [{ id: 'a', kind: 'image', tag: 'first' }, { id: 'b', kind: 'image', tag: 'ref' }];
    expect(setTag(refs, 'b', 'first').map((r) => r.tag)).toEqual(['ref', 'first']);
  });

  it('counts references against the model limits', () => {
    const refs: StudioRef[] = [{ id: 'a', kind: 'image', tag: 'ref' }, { id: 'b', kind: 'video', tag: 'ref' }];
    expect(refsCounter(refs, MODELS[0])).toBe('1 of 9 images · 1 of 3 videos');
  });

  it('H12 combines the type filter with Favorites', () => {
    const g = (type: 'image' | 'video', favorite: boolean): GenItem => ({ id: '', state: 'ready', type, prompt: '', meta: '', time: '', favorite });
    expect(matchesFilter(g('image', false), { type: 'image', favorites: true })).toBe(false);
    expect(matchesFilter(g('image', true), { type: 'image', favorites: true })).toBe(true);
    expect(matchesFilter(g('video', true), { type: 'image', favorites: false })).toBe(false);
    expect(matchesFilter(g('video', false), { type: 'all', favorites: false })).toBe(true);
  });
});
