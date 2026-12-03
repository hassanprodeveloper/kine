// DL-86: inferred fields persist with source 'inferred'; missing lists only nulls; a user edit makes the field 'user'.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ScriptExtractOutputSchema, SubjectFieldsSchema, subjectMissing } from '@kine/schema';
import { extractSubjects } from './extract-subjects';
import { applyFieldEdits } from './subjects';
import { step } from '../llm/steps/script-extract';

const recorded = ScriptExtractOutputSchema.parse(
  JSON.parse(readFileSync(new URL('../llm/steps/__fixtures__/script-extract-inferred.json', import.meta.url), 'utf8')),
);

describe('DL-86 inferred character details', () => {
  it('stores inferred fields as inferred and the rest as script', () => {
    const mara = extractSubjects(recorded).find((s) => s.name === 'Mara')!;
    expect(mara.fields['look']).toEqual({ value: 'Weathered oilskin coat, grey braid', source: 'inferred', missing: false });
    expect(mara.fields['personality']!.source).toBe('inferred');
    expect(mara.fields['role']).toEqual({ value: 'Keeper', source: 'script', missing: false });
    expect(mara.fields['ageRange']).toEqual({ value: null, source: 'script', missing: true });
    expect(SubjectFieldsSchema.safeParse(mara.fields).success).toBe(true);
  });

  it('lists only nulls in missing[]', () => {
    expect(subjectMissing(recorded.subjects[0]!)).toEqual(['ageRange', 'voiceDescription']);
  });

  it('turns an edited inferred field into a user field', () => {
    const mara = extractSubjects(recorded).find((s) => s.name === 'Mara')!;
    const next = applyFieldEdits(mara.fields, { look: 'Red coat' });
    expect(next['look']).toEqual({ value: 'Red coat', source: 'user', missing: false });
    expect(next['personality']!.source).toBe('inferred');
  });

  it('prompt carries the inference rule and still forbids inventing names', () => {
    expect(step.instructions).toMatch(/infer it from the scenes, dialogue, genre and tone/);
    expect(step.instructions).toMatch(/Never invent names, scenes or locations/);
    expect(step.instructions).not.toMatch(/use null for it/);
  });
});
