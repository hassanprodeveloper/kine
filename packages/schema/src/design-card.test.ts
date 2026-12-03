import { describe, expect, it } from 'vitest';
import { ALL_DESIGN_KEYS, DESIGN_FIELDS, DESIGN_FIELD_LABELS, designKeysOf } from './design-card';

describe('design card fields', () => {
  it('fixed keys per kind', () => {
    expect(designKeysOf('character')).toEqual(['face', 'hair', 'build', 'costume', 'palette', 'marks']);
    expect(designKeysOf('prop')).toEqual(['shape', 'material', 'palette', 'marks']);
    expect(designKeysOf('location')).toEqual(['layout', 'era', 'palette', 'marks']);
  });
  it('every key has a label and is listed once in ALL_DESIGN_KEYS', () => {
    for (const k of Object.values(DESIGN_FIELDS).flat()) expect(DESIGN_FIELD_LABELS[k]).toBeTruthy();
    expect(new Set(ALL_DESIGN_KEYS).size).toBe(ALL_DESIGN_KEYS.length);
    expect(ALL_DESIGN_KEYS).toHaveLength(10);
  });
});
