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
      expect(profileFor(id).checks.slice(0, 2)).toEqual(['camera_variety', 'hero_per_sequence']);
    }
    expect(profileFor('custom').checks).toEqual([]);
    expect(profileFor('custom').pacing.minDistinctMoves).toBeUndefined();
  });
  it('carries the V12 sound and pacing values (Q-V12-3); custom has none', () => {
    const silences = { short_video: null, short_film: 2, drama_episode: 2, long_form_film: 3, music_video: null, explainer_documentary: null } as const;
    for (const [id, n] of Object.entries(silences)) {
      const p = profileFor(id);
      expect(p.pacing.silencesBeforeTurn).toBe(n);
      expect(p.pacing.minSubtitleHoldSec).toBe(1.0);
      expect(p.pacing.minTitleHoldSec).toBe(2.0);
      expect(p.checks.includes('sound_coverage')).toBe(true);
      expect(p.checks.includes('planned_silences')).toBe(n !== null);
      expect(p.soundRules.length).toBeGreaterThanOrEqual(2);
      expect(p.soundRules.length).toBeLessThanOrEqual(3);
    }
    const c = profileFor('custom');
    expect(c.soundRules).toEqual([]);
    expect(c.checks).toEqual([]);
    expect(c.pacing).toEqual({});
  });
  it('carries the V5 structure options, hook time and story checks (Q-V5-6); custom has none', () => {
    const hook = { short_video: 3, short_film: 20, drama_episode: 60, long_form_film: 300, music_video: 10, explainer_documentary: 15 } as const;
    for (const [id, sec] of Object.entries(hook)) {
      const p = profileFor(id);
      expect(p.structureOptions).toHaveLength(3);
      expect(new Set(p.structureOptions).size).toBe(3);
      expect(p.pacing.hookWithinSec).toBe(sec);
      for (const c of ['story_hook', 'story_turn', 'story_ending', 'story_focus']) expect(p.checks).toContain(c);
    }
    const c = profileFor('custom');
    expect(c.structureOptions).toEqual([]);
    expect(c.pacing.hookWithinSec).toBeUndefined();
    expect(c.checks.some((k) => k.startsWith('story_'))).toBe(false);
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
