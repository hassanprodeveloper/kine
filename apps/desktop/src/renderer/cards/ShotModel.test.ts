import { describe, expect, it } from 'vitest';
import { shotModelView, usableVideoModels } from './ShotModel';

const M = (id: string, modality: string) => ({ id, displayName: id.toUpperCase(), modality });
const catalog = {
  models: [M('a', 'video'), M('b', 'video'), M('c', 'video'), M('i', 'image')],
  availability: [
    { modelId: 'a', provider: 'p', available: true },
    { modelId: 'b', provider: 'p', available: false },
    { modelId: 'c', provider: 'p', available: true },
    { modelId: 'i', provider: 'p', available: true },
  ],
  optionSpecs: {},
};

describe('video model chip (DL-93, A-93)', () => {
  const models = usableVideoModels(catalog as never);
  it('lists only usable video models in catalog order', () => {
    expect(models).toEqual([{ id: 'a', name: 'A' }, { id: 'c', name: 'C' }]);
  });
  it('a shot with no model shows the default (first usable) and marks it', () => {
    const v = shotModelView(models, null);
    expect(v).toMatchObject({ label: 'Default · A', unusable: false });
    expect(v.items.map((i) => [i.id, i.isDefault, i.selected])).toEqual([['a', true, false], ['c', false, false]]);
  });
  it('an own usable model shows its name and is selected', () => {
    expect(shotModelView(models, 'c')).toMatchObject({ label: 'C', unusable: false });
  });
  it('an unusable model is flagged', () => {
    expect(shotModelView(models, 'b', [{ id: 'b', name: 'B' }])).toMatchObject({ label: 'B', unusable: true });
  });

  describe('the default is the one DL-93 (1) resolves', () => {
    it('film default wins when usable', () => {
      expect(shotModelView(models, null, models, 'c', 'a').label).toBe('Default · C');
      expect(shotModelView(models, null, models, 'c', 'a').items.map((i) => i.isDefault)).toEqual([false, true]);
    });
    it('else the app default when usable', () => {
      expect(shotModelView(models, null, models, null, 'c').label).toBe('Default · C');
    });
    it('an unusable or non-video film default is skipped for the app default', () => {
      expect(shotModelView(models, null, models, 'b', 'c').label).toBe('Default · C');
      expect(shotModelView(models, null, models, 'i', 'c').label).toBe('Default · C');
    });
    it('both unusable falls to the first usable', () => {
      expect(shotModelView(models, null, models, 'b', 'zzz').label).toBe('Default · A');
    });
  });
});
