import { expect, it } from 'vitest';
import { ScenePlanInputSchema, ScenePlanOutputSchema, ScenePlanSchema } from './scene-plan';

const item = { purpose: 'Establish the room', framing: 'wide', camera: { kind: 'static' }, reason: 'Shows where Ana is.' };
const ok = { intent: 'Ana waits alone.', coverage: [item, { ...item, framing: 'close', camera: { kind: 'move', move: 'dolly_in' } }], signatureShot: { index: 1, reason: 'The slow push is the scene.' }, moveVariety: 'One push, rest static.' };

it('accepts a full plan and a null signature shot', () => {
  expect(ScenePlanSchema.parse(ok)).toEqual(ok);
  expect(ScenePlanSchema.safeParse({ ...ok, signatureShot: null }).success).toBe(true);
});
it('refuses an empty coverage', () => expect(ScenePlanSchema.safeParse({ ...ok, coverage: [] }).success).toBe(false));
it('refuses a signature index out of range', () => {
  expect(ScenePlanSchema.safeParse({ ...ok, signatureShot: { index: 2, reason: 'x' } }).success).toBe(false);
  expect(ScenePlanSchema.safeParse({ ...ok, signatureShot: { index: -1, reason: 'x' } }).success).toBe(false);
});
it('refuses a coverage item with two moves', () => {
  expect(ScenePlanSchema.safeParse({ ...ok, coverage: [{ ...item, camera: { kind: 'move', move: ['pan_left', 'tilt_up'] } }], signatureShot: null }).success).toBe(false);
  expect(ScenePlanSchema.safeParse({ ...ok, coverage: [{ ...item, camera: [{ kind: 'static' }, { kind: 'move', move: 'orbit' }] }], signatureShot: null }).success).toBe(false);
  expect(ScenePlanSchema.safeParse({ ...ok, coverage: [{ ...item, camera: { kind: 'move', move: 'orbit', second: 'pan_left' } }], signatureShot: null }).success).toBe(false);
});
it('refuses more than 30 coverage items and an over-long field', () => {
  expect(ScenePlanSchema.safeParse({ ...ok, coverage: Array.from({ length: 31 }, () => item), signatureShot: null }).success).toBe(false);
  expect(ScenePlanSchema.safeParse({ ...ok, intent: 'x'.repeat(401) }).success).toBe(false);
});
it('the step output wraps a plan; the input is strict', () => {
  expect(ScenePlanOutputSchema.safeParse({ plan: ok }).success).toBe(true);
  expect(ScenePlanOutputSchema.safeParse({ plan: { ...ok, coverage: [] } }).success).toBe(false);
  expect(ScenePlanInputSchema.safeParse({ nodeId: 'n', sceneId: 's', slugline: null, summary: null, text: null, bible: null, shotRules: [] }).success).toBe(true);
});
