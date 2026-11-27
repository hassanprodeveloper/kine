import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTRACT_SCHEMA, validateExtract, inventedCheck, summarizeRun, percentile } from './extract.ts';
import { generate } from './fixtures/scripts/gen-script.ts';

const good = () => ({
  scenes: [{ number: 1, slugline: 'INT. HARBOR OFFICE - NIGHT', summary: 's', characters: ['Mara Voss'], location: 'Harbor Office', estDurationSec: 60, dialogue: [{ speaker: 'Mara Voss', text: 'Hello.', parenthetical: null }], missing: [] }],
  subjects: [{ kind: 'character', name: 'Mara Voss', role: null, ageRange: '30s', look: null, personality: null, voiceDescription: null, firstSceneNumber: 1, missing: ['role', 'look', 'personality', 'voiceDescription'] }],
});
const truth = { scenes: [{ number: 1, slugline: 'INT. HARBOR OFFICE - NIGHT', location: 'Harbor Office', characters: ['Mara Voss'], speakers: ['Mara Voss'] }], subjects: [{ kind: 'character', name: 'Mara Voss', role: null, ageRange: '34', look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 }, { kind: 'location', name: 'Harbor Office', role: null, ageRange: null, look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 }] };

test('validator accepts a conforming object', () => {
  assert.deepEqual(validateExtract(good(), EXTRACT_SCHEMA), { valid: true, errors: [] });
});
test('validator rejects extra properties', () => {
  const o: any = good(); o.scenes[0].mood = 'tense'; o.extra = 1;
  const r = validateExtract(o, EXTRACT_SCHEMA);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('mood')) && r.errors.some((e) => e.includes('extra')), r.errors.join('|'));
});
test('validator rejects wrong types, bad enum, missing required, undefined', () => {
  const o: any = good(); o.scenes[0].number = '1'; o.subjects[0].kind = 'vehicle'; delete o.subjects[0].name;
  const r = validateExtract(o, EXTRACT_SCHEMA);
  assert.equal(r.valid, false);
  assert.ok(r.errors.length >= 3, r.errors.join('|'));
  assert.equal(validateExtract(undefined, EXTRACT_SCHEMA).valid, false);
});
test('invented check flags a name absent from ground truth and script text', () => {
  const o: any = good(); o.subjects.push({ ...o.subjects[0], name: 'Zed Quill' }); o.scenes[0].characters.push('Zed Quill');
  const r = inventedCheck(o, truth, 'MARA VOSS enters the Harbor Office.');
  assert.deepEqual(r.inventedNames, ['Zed Quill']);
});
test('invented check: name only in script text is not invented, but is non-canonical', () => {
  const o: any = good(); o.subjects[0].name = 'Mara';
  const r = inventedCheck(o, truth, 'MARA VOSS enters. Mara sits.');
  assert.deepEqual(r.inventedNames, []);
  assert.deepEqual(r.nonCanonicalNames, ['Mara']);
});
test('invented check flags non-null where truth is null (invented fields) and missing[] mismatch', () => {
  const o: any = good(); o.subjects[0].look = 'red coat';
  const r = inventedCheck(o, truth, 'MARA VOSS. Harbor Office');
  assert.deepEqual(r.inventedFields, ['Mara Voss.look']);
  assert.deepEqual(r.missingMismatch, ['Mara Voss']);
});
test('invented check flags a scene location not in truth', () => {
  const o: any = good(); o.scenes[0].location = 'Moon Base';
  const r = inventedCheck(o, truth, 'MARA VOSS Harbor Office');
  assert.deepEqual(r.inventedLocations, ['Moon Base']);
});
test('summarizeRun counts missing[] and sizes', () => {
  const s = summarizeRun(good());
  assert.equal(s.sceneCount, 1); assert.equal(s.subjectCount, 1); assert.equal(s.missingEntries, 4);
});
test('percentile (nearest rank)', () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 50), 3);
  assert.equal(percentile([5, 1, 3, 2, 4], 100), 5);
});
test('generator is deterministic and has ground truth for N scenes', () => {
  const a = generate(5, 7); const b = generate(5, 7);
  assert.equal(a.markdown, b.markdown);
  assert.deepEqual(a.truth, b.truth);
  assert.equal(a.truth.scenes.length, 5);
  for (const s of a.truth.scenes) assert.ok(a.markdown.includes(s.slugline), s.slugline);
  for (const c of a.truth.subjects.filter((x) => x.kind === 'character')) assert.ok(a.markdown.includes(c.name.toUpperCase()), c.name);
});
