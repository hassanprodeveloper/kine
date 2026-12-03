import { describe, expect, it } from 'vitest';
import { VIDEO_TYPES } from '@kine/schema';
import { buildProfiles, effectiveProfile, loadProfiles, profileFor } from './profiles';

describe('director profiles', () => {
  it('ships exactly the seven video types, each valid', () => {
    expect([...loadProfiles().keys()].sort()).toEqual([...VIDEO_TYPES].sort());
  });
  it('carries the Q-V3-2 defaults and type inputs', () => {
    expect(profileFor('short_video')).toMatchObject({ defaultLengthSec: 60, defaultAspectRatio: '9:16' });
    expect(profileFor('custom').defaultLengthSec).toBeNull();
    expect(profileFor('music_video').inputs.map((i) => i.key)).toEqual(['trackLengthSec']);
    expect(profileFor('drama_episode').inputs.map((i) => i.key)).toEqual(['seriesTitle', 'episodeNumber']);
  });
  it('every shipped profile has an empty skills slot, passed through the effective profile', () => {
    for (const id of VIDEO_TYPES) {
      expect(profileFor(id).skills).toEqual([]);
      expect(effectiveProfile(id, { skills: [{ id: 'x', step: 'y' }] }).skills).toEqual([]);
    }
  });
  it('carries the Q-V6-7 coverage thresholds and checks; custom runs none', () => {
    const min = { short_video: 2, short_film: 4, drama_episode: 4, long_form_film: 5, music_video: 5, explainer_documentary: 2 } as const;
    for (const [id, n] of Object.entries(min)) {
      expect(profileFor(id).pacing.minDistinctMoves).toBe(n);
      expect(profileFor(id).checks).toEqual(['camera_variety', 'hero_per_sequence']);
    }
    expect(profileFor('custom').checks).toEqual([]);
    expect(profileFor('custom').pacing.minDistinctMoves).toBeUndefined();
  });
  it('a broken file fails naming it', () => {
    expect(() => buildProfiles({ './profiles/bad.json': { default: { id: 'bad' } } })).toThrow('./profiles/bad.json');
  });
  it('effectiveProfile applies an override and ignores a non-setting key', () => {
    expect(effectiveProfile('short_film', { defaultLengthSec: 90 }).defaultLengthSec).toBe(90);
    expect(effectiveProfile('short_film', { nope: 1 })).toEqual(profileFor('short_film'));
  });
  it('profileFor refuses an unknown id', () => {
    expect(() => profileFor('zzz')).toThrow('zzz');
  });
});
