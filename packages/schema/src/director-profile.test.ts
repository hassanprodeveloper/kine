import { describe, expect, it } from 'vitest';
import { DirectorProfileSchema, PROFILE_SETTING_KEYS } from './director-profile';

const ok = { id: 'x', label: 'X', inputs: [], defaultLengthSec: null, defaultAspectRatio: '16:9', structureOptions: [], shotRules: [], soundRules: [], pacing: {}, checks: [] };

describe('DirectorProfileSchema', () => {
  it('accepts a minimal profile and an input with options', () => {
    expect(DirectorProfileSchema.safeParse(ok).success).toBe(true);
    const withInput = { ...ok, inputs: [{ key: 'k', label: 'K', type: 'choice', default: 'a', why: 'w', options: ['a'] }] };
    expect(DirectorProfileSchema.safeParse(withInput).success).toBe(true);
  });
  it('refuses an unknown field, a bad aspect and a bad input type', () => {
    expect(DirectorProfileSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(DirectorProfileSchema.safeParse({ ...ok, defaultAspectRatio: '4:3' }).success).toBe(false);
    expect(DirectorProfileSchema.safeParse({ ...ok, inputs: [{ key: 'k', label: 'K', type: 'date', default: null, why: 'w' }] }).success).toBe(false);
  });
  it('skills slot: defaults empty, parses an entry, refuses a missing step', () => {
    expect(DirectorProfileSchema.parse(ok).skills).toEqual([]);
    expect(DirectorProfileSchema.safeParse({ ...ok, skills: [{ id: 'x', step: 'treatment.write' }] }).success).toBe(true);
    expect(DirectorProfileSchema.safeParse({ ...ok, skills: [{ id: 'x' }] }).success).toBe(false);
  });
  it('lists the overridable settings', () => {
    expect(PROFILE_SETTING_KEYS).toHaveLength(7);
  });
});
