import { describe, expect, it } from 'vitest';
import type { DirectorProfile, Treatment } from '@kine/schema';
import { storyLint } from './story';

const s = { name: 'n', outline: 'o', reason: 'r' };
const clean: Treatment = {
  structures: [s, s, s], chosenIndex: 0, chosenReason: 'r', logline: 'l', subject: 'A lighthouse keeper', goal: 'Reach the shore',
  openingQuestion: 'Will the keeper reach the shore?', arc: { setup: 's', turn: 't', ending: 'e' }, endingAnswer: 'The keeper reaches the shore at dawn',
  benchmark: null, shotList: [],
  beats: [{ kind: 'hook', atSec: 2, text: 'h' }, { kind: 'turn', atSec: 20, text: 't' }, { kind: 'ending', atSec: 50, text: 'e' }],
};
const profile = (checks: string[], hook: number | null = 5): DirectorProfile =>
  ({ id: 'x', label: 'x', inputs: [], defaultLengthSec: null, defaultAspectRatio: '16:9', structureOptions: [], shotRules: [], soundRules: [], pacing: { hookWithinSec: hook }, checks, skills: [] }) as DirectorProfile;
const ALL = ['story_hook', 'story_turn', 'story_ending', 'story_focus'];
const codes = (t: Treatment, p = profile(ALL)) => storyLint(t, p).map((f) => f.code);

describe('storyLint', () => {
  it('is quiet on a clean treatment and deterministic', () => {
    expect(storyLint(clean, profile(ALL))).toEqual([]);
    expect(storyLint(clean, profile(ALL))).toEqual(storyLint(clean, profile(ALL)));
  });
  it('no_hook: no hook beat in time, or none at all', () => {
    expect(codes({ ...clean, beats: [{ kind: 'hook', atSec: 9, text: 'h' }, ...clean.beats.slice(1)] })).toEqual(['no_hook']);
    expect(codes({ ...clean, beats: clean.beats.slice(1) })).toEqual(['no_hook']);
  });
  it('no_hook needs a numeric hookWithinSec', () => {
    expect(codes({ ...clean, beats: clean.beats.slice(1) }, profile(ALL, null))).toEqual([]);
  });
  it('turn_count: zero or two turns', () => {
    const turn = { kind: 'turn' as const, atSec: 30, text: 't' };
    expect(codes({ ...clean, beats: clean.beats.filter((b) => b.kind !== 'turn') })).toEqual(['turn_count']);
    expect(codes({ ...clean, beats: [...clean.beats, turn] })).toEqual(['turn_count']);
  });
  it('ending_unanswered: no ending beat, or no shared content word', () => {
    expect(codes({ ...clean, beats: clean.beats.filter((b) => b.kind !== 'ending') })).toEqual(['ending_unanswered']);
    expect(codes({ ...clean, endingAnswer: 'It is the end of the day' })).toEqual(['ending_unanswered']);
    expect(codes({ ...clean, openingQuestion: 'Will it?', endingAnswer: 'The it' })).toEqual(['ending_unanswered']);
  });
  it('focus_split: " and ", "&" or "," in subject or goal', () => {
    expect(codes({ ...clean, subject: 'A cat and a dog' })).toEqual(['focus_split']);
    expect(codes({ ...clean, goal: 'Win & leave' })).toEqual(['focus_split']);
    expect(codes({ ...clean, goal: 'Win, then leave' })).toEqual(['focus_split']);
    expect(codes({ ...clean, subject: 'Sandy', goal: 'Understand' })).toEqual([]);
  });
  it('a profile without the check never fires it; custom runs none', () => {
    const bad = { ...clean, subject: 'a and b', beats: [{ kind: 'other' as const, atSec: 99, text: 'x' }] };
    expect(codes(bad, profile([]))).toEqual([]);
    expect(codes(bad, profile(['story_focus']))).toEqual(['focus_split']);
  });
});
