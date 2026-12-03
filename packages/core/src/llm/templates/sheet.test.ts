import { describe, expect, it } from 'vitest';
import { sheetPrompt } from './sheet';

const field = (value: string | null) => ({ value, source: 'user' as const, missing: value === null });
const STYLE = 'Style: lens 35mm; palette teal.';

describe('sheetPrompt (Q-2-18, Q-2-15)', () => {
  it('character: three views, description and the non-null fields, neutral background, style last', () => {
    expect(
      sheetPrompt({
        kind: 'character',
        subject: { name: 'Ali', fields: { role: field('courier'), ageRange: field('30s'), look: field('green jacket'), personality: field('wary'), voiceDescription: field('low') } },
        look: { description: 'Lean, short dark hair' },
        style: STYLE,
      }),
    ).toBe(
      'Character sheet of Ali, an original fictional character who does not resemble any real person. One image, three views left to right: (1) full body from the front without the head, (2) full body from the back with the head, (3) headshot. Lean, short dark hair; role courier; age range 30s; look green jacket; personality wary. Plain neutral background. Style: lens 35mm; palette teal.',
    );
  });

  it('character: null and blank fields and an empty description are omitted; no style, no trailing block', () => {
    expect(
      sheetPrompt({ kind: 'character', subject: { name: 'Ali', fields: { role: field(null), ageRange: field('  '), look: field('green jacket') } }, look: { description: '' }, style: null }),
    ).toBe(
      'Character sheet of Ali, an original fictional character who does not resemble any real person. One image, three views left to right: (1) full body from the front without the head, (2) full body from the back with the head, (3) headshot. look green jacket. Plain neutral background.',
    );
    expect(sheetPrompt({ kind: 'character', subject: { name: 'Ali', fields: {} }, look: { description: '' }, style: null })).toBe(
      'Character sheet of Ali, an original fictional character who does not resemble any real person. One image, three views left to right: (1) full body from the front without the head, (2) full body from the back with the head, (3) headshot. Plain neutral background.',
    );
  });

  it('prop: several angles', () => {
    expect(sheetPrompt({ kind: 'prop', subject: { name: 'Brass key', fields: {} }, look: { description: 'Old brass key' }, style: STYLE })).toBe(
      'Prop sheet of Brass key: one image showing the object from several angles: front, side, back, detail. Old brass key. Style: lens 35mm; palette teal.',
    );
    expect(sheetPrompt({ kind: 'prop', subject: { name: 'Brass key', fields: {} }, look: { description: '' }, style: null })).toBe(
      'Prop sheet of Brass key: one image showing the object from several angles: front, side, back, detail.',
    );
  });

  it('location: one wide establishing image', () => {
    expect(sheetPrompt({ kind: 'location', subject: { name: 'Rooftop', fields: {} }, look: { description: 'Wet concrete at dusk.' }, style: null })).toBe(
      'One wide establishing image of Rooftop. Wet concrete at dusk.',
    );
  });

  it('design fields of the card reach the template prompt (V4-T01: description part now built by designCardText)', () => {
    const base = { kind: 'character', subject: { name: 'Ali', fields: { hair: field('red') } }, look: { description: '' }, style: null } as const;
    expect(sheetPrompt(base)).toContain('hair red.');
    expect(sheetPrompt({ ...base, subject: { name: 'Ali', fields: { hair: field('black') } } })).toContain('hair black.');
    expect(sheetPrompt({ kind: 'prop', subject: { name: 'K', fields: { material: field('brass') } }, look: { description: '' }, style: null })).toContain('material brass.');
  });

  it('is deterministic', () => {
    const i = { kind: 'prop', subject: { name: 'K', fields: {} }, look: { description: 'd' }, style: null } as const;
    expect(sheetPrompt(i)).toBe(sheetPrompt(i));
  });
});
