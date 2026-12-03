import { describe, expect, it } from 'vitest';
import { FILM_TYPES, VISUAL_STYLES } from '@kine/schema';
import { STYLE_OPTIONS, TYPE_OPTIONS } from './NewFilmDialog';

describe('NewFilmDialog', () => {
  it('lists every DL-97 type and style id', () => {
    expect(TYPE_OPTIONS.map((t) => t.id)).toEqual([...FILM_TYPES]);
    expect(STYLE_OPTIONS.map((s) => s.id)).toEqual([...VISUAL_STYLES]);
  });
});
