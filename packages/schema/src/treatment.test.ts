import { describe, expect, it } from 'vitest';
import { TREATMENT_BEAT_KINDS, TreatmentFileSchema, TreatmentSchema } from './treatment';

const s = (n: string) => ({ name: n, outline: 'outline', reason: 'reason' });
const good = {
  structures: [s('a'), s('b'), s('c')],
  chosenIndex: 1,
  chosenReason: 'fits',
  logline: 'A line.',
  subject: 'Mira',
  goal: 'find the door',
  openingQuestion: 'Where is the door?',
  arc: { setup: 'x', turn: 'y', ending: 'z' },
  endingAnswer: 'The door is home.',
  benchmark: null,
  shotList: [{ shot: 'wide', reason: 'place', beatIndex: null }],
  beats: [{ kind: 'hook', atSec: 0, text: 'open' }],
};

describe('TreatmentSchema (DL-121)', () => {
  it('accepts a full treatment and a file wrapper', () => {
    expect(TreatmentSchema.safeParse(good).success).toBe(true);
    expect(TreatmentFileSchema.safeParse({ version: 1, source: 'user', updatedAt: 5, treatment: good }).success).toBe(true);
  });
  it('refuses two or four structures, chosenIndex 3, an unknown beat kind', () => {
    expect(TreatmentSchema.safeParse({ ...good, structures: [s('a'), s('b')] }).success).toBe(false);
    expect(TreatmentSchema.safeParse({ ...good, structures: [s('a'), s('b'), s('c'), s('d')] }).success).toBe(false);
    expect(TreatmentSchema.safeParse({ ...good, chosenIndex: 3 }).success).toBe(false);
    expect(TreatmentSchema.safeParse({ ...good, beats: [{ kind: 'nope', atSec: 0, text: 't' }] }).success).toBe(false);
    expect(TREATMENT_BEAT_KINDS).toEqual(['hook', 'setup', 'turn', 'climax', 'ending', 'other']);
  });
});

describe('TreatmentWriteOutputSchema (V5-T11)', () => {
  it('wraps a treatment and refuses a missing field', async () => {
    const { TreatmentWriteOutputSchema } = await import('./treatment');
    expect(TreatmentWriteOutputSchema.safeParse({ treatment: good }).success).toBe(true);
    const rest: Record<string, unknown> = { ...good };
    delete rest['goal'];
    expect(TreatmentWriteOutputSchema.safeParse({ treatment: rest }).success).toBe(false);
    expect(TreatmentWriteOutputSchema.safeParse({}).success).toBe(false);
  });
});
