import { describe, expect, it } from 'vitest';
import {
  BenchmarkSchema, PREFERENCE_SOURCES, PreferenceValueSchema, ProjectPreferencesSchema, STYLE_AXES, StyleLockSchema,
  VIDEO_TYPES, parseBenchmarkJson, parsePreferencesJson, parseStyleLockJson, parseStylePolicyJson,
  DEFAULT_PROMPT_SWITCHES, parsePromptSwitches,
} from './preferences';

const axes = { lens: 'a', light: 'b', palette: 'c', filmLook: 'd', texture: 'e', pace: 'f' };
const lock = { version: 1, imageAssetId: 'a1', axes, lockedAt: 5 };

describe('preferences contracts', () => {
  it('lists the seven video types and three sources', () => {
    expect(VIDEO_TYPES).toEqual(['short_video', 'short_film', 'drama_episode', 'long_form_film', 'music_video', 'explainer_documentary', 'custom']);
    expect(PREFERENCE_SOURCES).toEqual(['user', 'default', 'inferred']);
  });
  it('refuses a source outside the three', () => {
    expect(PreferenceValueSchema.safeParse({ value: 1, source: 'guess' }).success).toBe(false);
    expect(PreferenceValueSchema.safeParse({ value: 1, source: 'user' }).success).toBe(true);
  });
  it('requires unique custom keys', () => {
    const c = (key: string) => ({ key, label: key, value: { value: 'x', source: 'user' } });
    const base = { fields: {}, profileOverrides: {} };
    expect(ProjectPreferencesSchema.safeParse({ ...base, custom: [c('a'), c('b')] }).success).toBe(true);
    expect(ProjectPreferencesSchema.safeParse({ ...base, custom: [c('a'), c('a')] }).success).toBe(false);
  });
  it('refuses a lock missing an axis or with an axis over 120 chars', () => {
    expect(STYLE_AXES).toEqual(['lens', 'light', 'palette', 'filmLook', 'texture', 'pace']);
    expect(StyleLockSchema.safeParse(lock).success).toBe(true);
    const missing: Record<string, string> = { ...axes };
    delete missing.pace;
    expect(StyleLockSchema.safeParse({ ...lock, axes: missing }).success).toBe(false);
    expect(StyleLockSchema.safeParse({ ...lock, axes: { ...axes, lens: 'x'.repeat(121) } }).success).toBe(false);
    expect(StyleLockSchema.safeParse({ ...lock, version: 0 }).success).toBe(false);
  });
  it('benchmark is {learn, avoid}', () => {
    expect(BenchmarkSchema.safeParse({ learn: 'pace', avoid: 'logos' }).success).toBe(true);
    expect(BenchmarkSchema.safeParse({ learn: 'pace' }).success).toBe(false);
  });
  it('lenient parsers fall back to defaults on empty or bad JSON', () => {
    const d = { fields: {}, custom: [], profileOverrides: {} };
    expect(parsePreferencesJson('{}')).toEqual(d);
    expect(parsePreferencesJson('not json')).toEqual(d);
    expect(parseStylePolicyJson('')).toEqual({ inAssetImages: true, inVideoPrompts: true });
    expect(parseStyleLockJson(null)).toBeNull();
    expect(parseStyleLockJson('{"lens":1}')).toBeNull();
    expect(parseStyleLockJson(JSON.stringify(lock))).toEqual(lock);
    expect(parseBenchmarkJson(null)).toBeNull();
    expect(parseBenchmarkJson('{"learn":"a","avoid":"b"}')).toEqual({ learn: 'a', avoid: 'b' });
  });
});

describe('prompt switches (V10-T06)', () => {
  it('reads anything unusable as both on and keeps the other key on a partial object', () => {
    const on = { ownershipSentences: true, constantsBlock: true };
    expect(DEFAULT_PROMPT_SWITCHES).toEqual(on);
    for (const v of [{}, null, 'x', { promptSwitches: { constantsBlock: 'no' } }]) expect(parsePromptSwitches(v)).toEqual(on);
    expect(parsePromptSwitches({ promptSwitches: { constantsBlock: false } })).toEqual({ ownershipSentences: true, constantsBlock: false });
    expect(parsePromptSwitches({ promptSwitches: { ownershipSentences: false, constantsBlock: false } })).toEqual({ ownershipSentences: false, constantsBlock: false });
  });
});
