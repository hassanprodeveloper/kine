// Common director inputs (V3-T01, DL-111 (3)): defaults, resolution, validation and the preamble block.
import { describe, expect, it } from 'vitest';
import { COMMON_INPUTS, preferencesBlock, resolvePreferences, validateGiven, withDefaults } from './preferences';

describe('preferences', () => {
  it('lists the seven common fields with the Q-V3-2 defaults', () => {
    expect(COMMON_INPUTS.map((i) => i.key)).toEqual(['lengthSec', 'aspectRatio', 'language', 'voice', 'subtitles', 'mustHaveShots', 'brandRules']);
    const d = withDefaults({}, COMMON_INPUTS);
    expect(d['lengthSec']).toEqual({ value: null, source: 'default' });
    expect(d['aspectRatio']).toEqual({ value: '16:9', source: 'default' });
    expect(d['language']).toEqual({ value: 'English', source: 'default' });
    expect(d['voice']).toEqual({ value: null, source: 'default' });
    expect(d['subtitles']).toEqual({ value: false, source: 'default' });
    expect(d['mustHaveShots']).toEqual({ value: [], source: 'default' });
    expect(d['brandRules']).toEqual({ value: [], source: 'default' });
  });
  it('takes the aspect default from the brief', () => {
    expect(withDefaults({}, COMMON_INPUTS, '9:16')['aspectRatio']).toEqual({ value: '9:16', source: 'default' });
  });
  it('marks given fields user and the rest default', () => {
    const d = withDefaults({ lengthSec: 90 }, COMMON_INPUTS);
    expect(d['lengthSec']).toEqual({ value: 90, source: 'user' });
    expect(d['language']?.source).toBe('default');
  });
  it('refuses unknown keys and wrong types, naming the field', () => {
    expect(() => validateGiven({ nope: 1 }, COMMON_INPUTS)).toThrow(/nope/);
    expect(() => validateGiven({ lengthSec: 'long' }, COMMON_INPUTS)).toThrow(/lengthSec/);
    expect(() => validateGiven({ aspectRatio: '4:3' }, COMMON_INPUTS)).toThrow(/aspectRatio/);
    expect(() => validateGiven({ subtitles: 'yes' }, COMMON_INPUTS)).toThrow(/subtitles/);
    expect(() => validateGiven({ mustHaveShots: [1] }, COMMON_INPUTS)).toThrow(/mustHaveShots/);
    expect(() => validateGiven({ lengthSec: 90, voice: null }, COMMON_INPUTS)).not.toThrow();
  });
  it('resolves stored values over defaults, listing every input', () => {
    const r = resolvePreferences({ fields: { language: { value: 'French', source: 'user' } }, custom: [], profileOverrides: {} }, COMMON_INPUTS);
    expect(r).toHaveLength(7);
    expect(r.find((f) => f.key === 'language')).toMatchObject({ value: 'French', source: 'user', label: 'Language' });
    expect(r.find((f) => f.key === 'subtitles')).toMatchObject({ value: false, source: 'default' });
  });
  it('prints the block with labels, "not set" for null and custom last', () => {
    const custom = [{ key: 'mood', label: 'Mood', value: { value: 'calm', source: 'user' as const } }];
    const r = resolvePreferences({ fields: {}, custom, profileOverrides: {} }, COMMON_INPUTS);
    const block = preferencesBlock(r, custom);
    expect(block.startsWith('# Film preferences')).toBe(true);
    for (const i of COMMON_INPUTS) expect(block).toContain(i.label);
    expect(block).toContain('Length (seconds): not set');
    expect(block.trimEnd().endsWith('- Mood: calm')).toBe(true);
  });
});
