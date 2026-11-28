import { describe, expect, it } from 'vitest';
import { defaultPanelCrops } from '@kine/schema';
import { effectivePanelCrops, validatePanelCrops } from './crops';

const custom = {
  front: { x: 0, y: 0, w: 0.5, h: 1 },
  back: { x: 0.5, y: 0, w: 0.25, h: 1 },
  headshot: { x: 0.75, y: 0, w: 0.25, h: 0.5 },
};

describe('effectivePanelCrops (Q-2-29)', () => {
  it('NULL or missing panel_crops means the default thirds', () => {
    expect(effectivePanelCrops({ panel_crops: null })).toEqual(defaultPanelCrops());
    expect(effectivePanelCrops({})).toEqual(defaultPanelCrops());
  });
  it('returns the saved crops', () => {
    expect(effectivePanelCrops({ panel_crops: custom })).toEqual(custom);
  });
  it('falls back to the defaults for a stored value that is invalid', () => {
    expect(effectivePanelCrops({ panel_crops: { front: { x: 2, y: 0, w: 1, h: 1 } } })).toEqual(defaultPanelCrops());
  });
});

describe('validatePanelCrops', () => {
  it('accepts in-bounds boxes', () => {
    expect(validatePanelCrops(custom)).toEqual({ ok: true, crops: custom });
    expect(validatePanelCrops(defaultPanelCrops()).ok).toBe(true);
  });
  it('rejects boxes outside 0..1, zero size and malformed input', () => {
    expect(validatePanelCrops({ ...custom, front: { x: 0.6, y: 0, w: 0.6, h: 1 } }).ok).toBe(false);
    expect(validatePanelCrops({ ...custom, back: { x: -0.1, y: 0, w: 0.2, h: 1 } }).ok).toBe(false);
    expect(validatePanelCrops({ ...custom, back: { x: 0, y: 0, w: 0, h: 1 } }).ok).toBe(false);
    expect(validatePanelCrops({ ...custom, back: { x: 0, y: 0, w: 0.5, h: 0 } }).ok).toBe(false);
    expect(validatePanelCrops(null).ok).toBe(false);
  });
});
