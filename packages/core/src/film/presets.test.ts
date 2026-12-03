import { FILM_TYPES, TONES, VISUAL_STYLES } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { FILM_TYPE_PRESETS, styleSeedFor, VISUAL_STYLE_PRESETS } from './presets';

// Studios, artists and franchises that provider filters reject (plan §6.3).
const DENY = ['disney', 'pixar', 'ghibli', 'marvel', 'dreamworks', 'warner', 'netflix', 'spielberg', 'tarantino', 'kubrick', 'nolan', 'miyazaki', 'star wars', 'harry potter', 'aardman', 'laika', 'wes anderson', 'simpsons'];

describe('film presets (DL-97)', () => {
  it('cover every id with a label and a guide fragment', () => {
    for (const t of FILM_TYPES) {
      expect(FILM_TYPE_PRESETS[t].label).not.toBe('');
      expect(FILM_TYPE_PRESETS[t].guide).not.toBe('');
      for (const tone of FILM_TYPE_PRESETS[t].defaultTone) expect(TONES).toContain(tone);
      expect(FILM_TYPE_PRESETS[t].defaultTone.length).toBeLessThanOrEqual(3);
    }
    for (const s of VISUAL_STYLES) {
      expect(VISUAL_STYLE_PRESETS[s].label).not.toBe('');
      expect(VISUAL_STYLE_PRESETS[s].guide).not.toBe('');
    }
  });

  it('name no studio, artist or franchise', () => {
    const text = JSON.stringify([FILM_TYPE_PRESETS, VISUAL_STYLE_PRESETS]).toLowerCase();
    for (const word of DENY) expect(text).not.toContain(word);
  });

  it('seeds style_json from the style; free text carries styleCustom', () => {
    expect(styleSeedFor({ style: 'anime' })).toEqual({ ...VISUAL_STYLE_PRESETS.anime.seed, freeText: null });
    expect(styleSeedFor({ style: 'custom', styleCustom: 'Woodcut' })).toEqual({ freeText: 'Woodcut' });
  });
});
