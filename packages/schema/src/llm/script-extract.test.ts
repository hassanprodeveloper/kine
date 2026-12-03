import * as z from 'zod';
// The recorded S2.4 output (spikes/cli/fixtures/extract); a JSON import keeps node:* out of the schema package.
import sampleOutput from '../../../../spikes/cli/fixtures/extract/sample-005min-run1.output.json';
import { describe, expect, it } from 'vitest';
import {
  ScriptExtractInputSchema,
  ScriptExtractOutputSchema,
  sceneMissing,
  subjectMissing,
  type ExtractedScene,
  type ExtractedSubject,
} from './script-extract';

const sample: unknown = sampleOutput;

const scene = (over: Partial<ExtractedScene> = {}): ExtractedScene => ({
  number: 1,
  slugline: 'INT. ROOM - DAY',
  summary: 'Something happens.',
  characters: ['MARA'],
  location: 'ROOM',
  estDurationSec: 30,
  dialogue: [],
  ...over,
});
const subject = (over: Partial<ExtractedSubject> = {}): ExtractedSubject => ({
  kind: 'character',
  name: 'MARA',
  role: 'lead',
  ageRange: '30s',
  look: 'tall',
  personality: 'calm',
  voiceDescription: 'low',
  firstSceneNumber: 1,
  ...over,
});

describe('ScriptExtractOutputSchema', () => {
  it('accepts the recorded S2.4 5-scene output (8 subjects)', () => {
    const r = ScriptExtractOutputSchema.safeParse(sample);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.scenes).toHaveLength(5);
      expect(r.data.subjects).toHaveLength(8);
    }
  });

  it('rejects an unknown field and a wrong type', () => {
    expect(ScriptExtractOutputSchema.safeParse({ scenes: [{ ...scene(), extra: 1 }], subjects: [] }).success).toBe(false);
    expect(ScriptExtractOutputSchema.safeParse({ scenes: [scene({ number: 'x' as unknown as number })], subjects: [] }).success).toBe(false);
  });

  it('emits the S2.4 JSON Schema style: additionalProperties false, nullable fields as type [string, null]', () => {
    const js = z.toJSONSchema(ScriptExtractOutputSchema) as unknown as {
      additionalProperties?: boolean;
      properties: { scenes: { items: { additionalProperties?: boolean; properties: Record<string, { type?: unknown }> } } };
    };
    expect(js.additionalProperties).toBe(false);
    const item = js.properties.scenes.items;
    expect(item.additionalProperties).toBe(false);
    for (const f of ['slugline', 'summary', 'location']) expect(item.properties[f]?.type).toEqual(['string', 'null']);
  });

  it('input carries the script text', () => {
    expect(ScriptExtractInputSchema.safeParse({ text: 'INT. A - DAY' }).success).toBe(true);
    expect(ScriptExtractInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('computed missing[] (P10-f)', () => {
  it('lists the null scene fields in schema order', () => {
    expect(sceneMissing(scene())).toEqual([]);
    expect(sceneMissing(scene({ slugline: null, estDurationSec: null }))).toEqual(['slugline', 'estDurationSec']);
    expect(sceneMissing(scene({ summary: null, location: null }))).toEqual(['summary', 'location']);
  });

  it('lists the null subject fields in schema order', () => {
    expect(subjectMissing(subject())).toEqual([]);
    expect(subjectMissing(subject({ role: null, look: null, personality: null }))).toEqual(['role', 'look', 'personality']);
    expect(subjectMissing(subject({ ageRange: null, voiceDescription: null }))).toEqual(['ageRange', 'voiceDescription']);
  });

  it('ignores a model-supplied missing[] (it is parsed but never used)', () => {
    const parsed = ScriptExtractOutputSchema.parse({ scenes: [{ ...scene(), missing: ['summary'] }], subjects: [{ ...subject(), missing: ['look'] }] });
    expect(sceneMissing(parsed.scenes[0]!)).toEqual([]);
    expect(subjectMissing(parsed.subjects[0]!)).toEqual([]);
  });
});
