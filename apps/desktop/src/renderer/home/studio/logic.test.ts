import { describe, expect, it } from 'vitest';
import type { OptionSpec } from '@kine/schema';
import { controlFor, moveRefs, filterModelGroups, groupByProvider, panelSpecs, ratioGlyph, settingsSummary, modelMenu, reconcileOptions, matchesFilter, modelForType, refsCounter, kindFull, setTag, tagChoices, toPayloadRefs } from './logic';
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

  it('H3 menu: grouped by provider, selected checked, Manage providers last', () => {
    const menu = modelMenu(MODELS, 'video', 'kl');
    expect(menu.groups.map((g) => g.provider)).toEqual(['BytePlus', 'Kling', 'MiniMax']);
    expect(menu.groups.flatMap((g) => g.models).filter((x) => x.checked).map((x) => x.model.id)).toEqual(['kl']);
    expect(menu.last).toBe('manage-providers');
  });

  it('H1 no model of the type gives null ("No model")', () => {
    expect(modelForType([], null, 'video')).toBeNull();
  });

  it('H2 falls back to the default and reports the changed option', () => {
    const specs: OptionSpec[] = [
      { key: 'duration', type: 'int', label: 'Duration', default: 5, min: 4, max: 15 },
      { key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', options: [{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }] },
      { key: 'audio', type: 'bool', label: 'Audio', default: true },
    ];
    const r = reconcileOptions(specs, { duration: 20, resolution: '1080p' });
    expect(r.values).toEqual({ duration: 5, resolution: '1080p', audio: true });
    expect(r.changed).toEqual(['Duration']);
  });
});

describe('kindFull (H4)', () => {
  const ref = (id: string, kind: 'image' | 'video' | 'audio'): StudioRef => ({ id, kind, tag: 'ref' });
  const model = { ...m('x', 'P', 'video'), limits: { image: 2, video: 1 } };
  it('is full at the model limit and for a kind it lists no limit for', () => {
    expect(kindFull([ref('a', 'image')], model, 'image')).toBe(false);
    expect(kindFull([ref('a', 'image'), ref('b', 'image')], model, 'image')).toBe(true);
    expect(kindFull([], model, 'audio')).toBe(true);
    expect(kindFull([], undefined, 'image')).toBe(true);
  });
});

describe('toPayloadRefs (V13-T01)', () => {
  it('sends the composer refs with the role the tag means, in order', () => {
    const refs: StudioRef[] = [
      { id: 'a1', kind: 'image', tag: 'first' },
      { id: 'a2', kind: 'image', tag: 'ref' },
      { id: 'a3', kind: 'image', tag: 'last' },
    ];
    expect(toPayloadRefs(refs)).toEqual([
      { assetId: 'a1', role: 'first_frame' },
      { assetId: 'a2', role: 'reference' },
      { assetId: 'a3', role: 'last_frame' },
    ]);
  });
});

describe('filterModelGroups (U11-T02)', () => {
  const m = (id: string, name: string, provider: string): StudioModel => ({ id, name, provider, type: 'video', sub: '', frames: { first: false, last: false }, limits: {}, options: [] });
  const groups = [
    { provider: 'BytePlus', models: [m('a', 'Seedance 2.5', 'BytePlus'), m('b', 'Seedance 2.0 Fast', 'BytePlus')] },
    { provider: 'Kling', models: [m('c', 'Kling 3.0', 'Kling')] },
  ];
  it('returns the groups untouched for an empty or blank query', () => {
    expect(filterModelGroups(groups, '')).toBe(groups);
    expect(filterModelGroups(groups, '  ')).toBe(groups);
  });
  it('matches the model name, case-insensitively, and drops empty groups', () => {
    expect(filterModelGroups(groups, 'KLING').map((g) => g.provider)).toEqual(['Kling']);
    expect(filterModelGroups(groups, 'fast')[0]?.models.map((x) => x.id)).toEqual(['b']);
  });
  it('matches the provider name and keeps all of its models', () => {
    expect(filterModelGroups(groups, 'byteplus')[0]?.models).toHaveLength(2);
  });
  it('returns no groups when nothing matches', () => {
    expect(filterModelGroups(groups, 'zzz')).toEqual([]);
  });
});

describe('settings panel rules (U11-T03)', () => {
  const opts = (n: number) => Array.from({ length: n }, (_, i) => ({ value: `v${i}`, label: `V${i}` }));
  const enumSpec = (key: string, n: number): OptionSpec => ({ key, type: 'enum', label: key, default: 'v0', options: opts(n) });
  it('draws a short list as tiles and a long list as a select', () => {
    expect(controlFor(enumSpec('aspect', 7))).toBe('tiles');
    expect(controlFor(enumSpec('size', 8))).toBe('select');
  });
  it('draws a numeric range without a list as a slider, with a list as tiles', () => {
    expect(controlFor({ key: 'fps', type: 'int', label: 'FPS', default: 24, min: 12, max: 60 })).toBe('slider');
    expect(controlFor({ key: 'duration', type: 'int', label: 'Duration', default: 5, options: [{ value: 5, label: '5 s' }] })).toBe('tiles');
  });
  it('draws a string as text', () => {
    expect(controlFor({ key: 'negative', type: 'string', label: 'Negative', default: '' })).toBe('text');
  });
  it('keeps switches out of the panel (they stay on the bar)', () => {
    const specs: OptionSpec[] = [enumSpec('a', 2), { key: 'audio', type: 'bool', label: 'Audio', default: true }];
    expect(panelSpecs(specs).map((s) => s.key)).toEqual(['a']);
  });
  it('summarises the current values by option label, in spec order', () => {
    const specs: OptionSpec[] = [
      { key: 'aspect', type: 'enum', label: 'Aspect', default: '16:9', options: [{ value: '16:9', label: '16:9' }] },
      { key: 'duration', type: 'int', label: 'Duration', default: 10, options: [{ value: 10, label: '10 s' }] },
      { key: 'audio', type: 'bool', label: 'Audio', default: true },
    ];
    expect(settingsSummary(specs, { aspect: '16:9', duration: 10, audio: true })).toBe('16:9 · 10 s');
    expect(settingsSummary([], {})).toBe('');
  });
  it('reads a ratio glyph from "w:h" and nothing from other values', () => {
    expect(ratioGlyph('16:9')).toEqual({ w: 16, h: 9 });
    expect(ratioGlyph('9:16')).toEqual({ w: 9, h: 16 });
    expect(ratioGlyph('auto')).toBeNull();
    expect(ratioGlyph('adaptive')).toBeNull();
  });
});

describe('moveRefs (U11 reorder)', () => {
  const r = (id: string): StudioRef => ({ id, kind: 'image', tag: 'ref' });
  const ids = (x: readonly StudioRef[]) => x.map((i) => i.id);
  const list = [r('a'), r('b'), r('c'), r('d')];
  it('moves a tile before or after a target', () => {
    expect(ids(moveRefs(list, ['d'], 'a', 'before'))).toEqual(['d', 'a', 'b', 'c']);
    expect(ids(moveRefs(list, ['a'], 'c', 'after'))).toEqual(['b', 'c', 'a', 'd']);
  });
  it('moves several tiles together keeping their order', () => {
    expect(ids(moveRefs(list, ['d', 'b'], 'a', 'before'))).toEqual(['b', 'd', 'a', 'c']);
  });
  it('leaves the list alone when the target is one of the moved tiles or unknown', () => {
    expect(moveRefs(list, ['b'], 'b', 'before')).toBe(list);
    expect(moveRefs(list, ['b'], 'zz', 'after')).toBe(list);
  });
});
