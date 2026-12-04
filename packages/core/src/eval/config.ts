// V10-T01: schemas of the evaluation harness (run config, case, setting). No provider and no key is ever read here.
import * as z from 'zod';
import { PromptSwitchesSchema, SceneBibleSchema, SHOT_SIZES, StylePolicySchema, SUBJECT_KINDS, VIDEO_TYPES } from '@kine/schema';

const Money = z.strictObject({ amount: z.number().min(0), unit: z.string().min(1) });

export const RunConfigSchema = z.strictObject({
  mode: z.enum(['ci', 'real']),
  outDir: z.string().min(1),
  videoModelId: z.string().min(1),
  imageModelId: z.string().min(1),
  takesPerCell: z.number().int().min(1).max(5).default(2),
  cap: Money,
  prices: z.record(z.string(), z.strictObject({ amount: z.number().min(0), unit: z.string().min(1), source: z.string().url() })),
  cases: z.array(z.string().min(1)).optional(),
  settings: z.array(z.string().min(1)).optional(),
});
export type RunConfig = z.output<typeof RunConfigSchema>;

const Key = z.string().regex(/^[a-z][a-z0-9_-]*$/);

export const EvalCaseSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  film: z.strictObject({ name: z.string().min(1), videoType: z.enum(VIDEO_TYPES) }),
  style: z.strictObject({ text: z.string().min(1) }),
  subjects: z
    .array(z.strictObject({ key: Key, kind: z.enum(SUBJECT_KINDS), name: z.string().min(1), description: z.string().min(1) }))
    .min(1)
    .max(6),
  scene: z.strictObject({ heading: z.string().min(1), bible: SceneBibleSchema }),
  shot: z.strictObject({
    subjectAction: z.string().min(1),
    shotSize: z.enum(SHOT_SIZES),
    cameraAngle: z.string().min(1),
    cameraMovement: z.string().min(1),
    durationSec: z.number().positive(),
    /** `speaker` is a subject `key` of the case. */
    dialogue: z.array(z.strictObject({ speaker: Key, line: z.string().min(1), delivery: z.string().nullable() })),
  }),
});
export type EvalCase = z.output<typeof EvalCaseSchema>;

export const EvalSettingSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9_-]+$/),
  label: z.string().min(1),
  hypothesis: z.enum(['H1', 'H2', 'H3']).nullable(),
  stylePolicy: StylePolicySchema,
  promptSwitches: PromptSwitchesSchema,
});
export type EvalSetting = z.output<typeof EvalSettingSchema>;
