import { expect, it } from 'vitest';
import { SceneBibleInputSchema, SceneBibleOutputSchema, SceneBibleSchema } from './scene-bible';

const ok = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Warm lamp', present: [{ subjectId: null, name: 'Ana' }], carriesOver: ['Cold coffee'] };

it('accepts a full bible', () => expect(SceneBibleSchema.parse(ok)).toEqual(ok));
it('refuses an over-long field', () => {
  expect(SceneBibleSchema.safeParse({ ...ok, place: 'x'.repeat(201) }).success).toBe(false);
  expect(SceneBibleSchema.safeParse({ ...ok, present: [{ subjectId: null, name: 'x'.repeat(81) }] }).success).toBe(false);
  expect(SceneBibleSchema.safeParse({ ...ok, carriesOver: Array.from({ length: 11 }, () => 'a') }).success).toBe(false);
});
it('refuses more than 20 present', () => {
  expect(SceneBibleSchema.safeParse({ ...ok, present: Array.from({ length: 21 }, (_, i) => ({ subjectId: null, name: `p${i}` })) }).success).toBe(false);
  expect(SceneBibleSchema.safeParse({ ...ok, present: Array.from({ length: 20 }, (_, i) => ({ subjectId: null, name: `p${i}` })) }).success).toBe(true);
});

it('the step output wraps a full bible and refuses a missing field', () => {
  expect(SceneBibleOutputSchema.safeParse({ bible: ok }).success).toBe(true);
  const noLight: Record<string, unknown> = { ...ok };
  delete noLight['light'];
  expect(SceneBibleOutputSchema.safeParse({ bible: noLight }).success).toBe(false);
  expect(SceneBibleOutputSchema.safeParse({ bible: ok, extra: 1 }).success).toBe(false);
});
it('the step input is closed and takes a null previous bible', () => {
  const input = { nodeId: 'n', sceneId: 's', slugline: null, summary: null, text: null, subjects: [], previousBible: null };
  expect(SceneBibleInputSchema.safeParse(input).success).toBe(true);
  expect(SceneBibleInputSchema.safeParse({ ...input, other: 1 }).success).toBe(false);
});
