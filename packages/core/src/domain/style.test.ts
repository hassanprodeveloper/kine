import { describe, expect, it } from 'vitest';
import { normalizeStyle, styleBlockText } from './style';

describe('styleBlockText (Q-2-15, Q-2-2)', () => {
  it('no style and no override gives no block', () => {
    expect(styleBlockText(null, null)).toBeNull();
    expect(styleBlockText({}, null)).toBeNull();
    expect(styleBlockText({ lens: '  ', lighting: null, freeText: '' }, null)).toBeNull();
  });

  it('joins non-empty fields in the fixed order, free text last', () => {
    expect(
      styleBlockText({ freeText: 'Handheld.', filmLook: '16mm grain', palette: 'teal and amber', lighting: 'dusk', lens: '35mm' }, null),
    ).toBe('Style: lens 35mm; lighting dusk; palette teal and amber; film look 16mm grain. Handheld.');
  });

  it('skips empty fields without leaving separators', () => {
    expect(styleBlockText({ lens: '35mm', palette: 'teal' }, null)).toBe('Style: lens 35mm; palette teal.');
    expect(styleBlockText({ freeText: 'Quiet and cold' }, null)).toBe('Style: Quiet and cold');
  });

  it('a scene override replaces the project style, it does not merge', () => {
    expect(styleBlockText({ lens: '35mm', palette: 'teal' }, { lighting: 'noon' })).toBe('Style: lighting noon.');
  });

  it('an empty override falls back to the project style', () => {
    expect(styleBlockText({ lens: '35mm' }, {})).toBe('Style: lens 35mm.');
    expect(styleBlockText({ lens: '35mm' }, { lens: ' ' })).toBe('Style: lens 35mm.');
  });

  it('an override with no project style still applies', () => {
    expect(styleBlockText(null, { palette: 'mono' })).toBe('Style: palette mono.');
  });
});

describe('normalizeStyle', () => {
  it('trims, drops blank and null fields, keeps the field order', () => {
    expect(normalizeStyle({ freeText: ' x ', lens: ' 50mm ', palette: '', lighting: null })).toEqual({ lens: '50mm', freeText: 'x' });
    expect(Object.keys(normalizeStyle({ freeText: 'x', lens: 'y' }))).toEqual(['lens', 'freeText']);
  });
});
