import { describe, expect, it } from 'vitest';
import { designCardText } from './design-card';

const f = (value: string | null) => ({ value, source: 'user' as const, missing: value === null });
const look = { name: 'Variant 1', description: '' };

describe('designCardText (V4-T01)', () => {
  it('keeps DESIGN_FIELDS order, skips empty fields, then extraction keys for characters', () => {
    const fields = { marks: f('scar'), face: f('narrow'), hair: f('  '), costume: f('green jacket'), role: f('courier') };
    expect(designCardText('character', 'Ali', fields, { name: 'V', description: 'Lean' })).toBe('Lean; face narrow; costume green jacket; marks scar; role courier.');
  });
  it('is deterministic and empty when nothing is written', () => {
    const fields = { shape: f('round'), material: f('brass') };
    expect(designCardText('prop', 'Key', fields, look)).toBe(designCardText('prop', 'Key', fields, look));
    expect(designCardText('prop', 'Key', fields, look)).toBe('shape round; material brass.');
    expect(designCardText('location', 'Roof', {}, look)).toBe('');
  });
  it('ignores keys of another kind and extraction keys for non-characters', () => {
    expect(designCardText('prop', 'Key', { hair: f('x'), role: f('y'), era: f('z') }, look)).toBe('');
  });
  it('adds a first line `Variant: <kind> — <name>` when the kind is set (V4-T03)', () => {
    const fields = { shape: f('round') };
    expect(designCardText('prop', 'Key', fields, { name: 'Rusty', description: '', variantKind: 'condition' })).toBe('Variant: condition — Rusty\nshape round.');
    expect(designCardText('prop', 'Key', fields, { name: 'Rusty', description: '', variantKind: null })).toBe('shape round.');
  });
});
