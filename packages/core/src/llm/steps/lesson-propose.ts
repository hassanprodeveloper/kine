// `lesson.propose` (DL-100 (2), (3), 08 §7): Claude turns grouped recurring issues into one imperative sentence of at most 25
// words, or returns the existing lesson's id when it already covers them. Scope film (the film preamble is prepended).
import * as z from 'zod';
import { LessonProposeOutputSchema, type LessonProposeOutput } from '@kine/schema';
import { defineStep } from './define';

export const LESSON_PROPOSE_STEP_ID = 'lesson.propose';

export interface LessonProposeInput {
  nodeId: string;
  category: string;
  scope: { kind: string; id: string | null; modelId: string | null; cardKind: string | null };
  issues: { description: string | null; fixInstruction: string | null; likelyCause: string | null; cardKind: string }[];
  /** The lesson of the same category + scope, when one exists. */
  existing: { id: string; text: string } | null;
}

const InputSchema: z.ZodType<LessonProposeInput> = z.strictObject({
  nodeId: z.string(),
  category: z.string(),
  scope: z.strictObject({ kind: z.string(), id: z.string().nullable(), modelId: z.string().nullable(), cardKind: z.string().nullable() }),
  issues: z.array(z.strictObject({ description: z.string().nullable(), fixInstruction: z.string().nullable(), likelyCause: z.string().nullable(), cardKind: z.string() })),
  existing: z.strictObject({ id: z.string(), text: z.string() }).nullable(),
});

const INSTRUCTIONS = `You write one lesson for a film production tool from problems that keep coming back in the same film.

You get the problems (same category, same scope). Return one JSON object that matches the schema:
- lesson: one imperative sentence of at most 25 words that tells the generator what to do or avoid next time; null when the problems give no general lesson.
- lessonId: only when an existing lesson is given: its id. When the existing lesson already covers these problems, return lesson null (or its own text). Otherwise return a merged sentence in lesson.
Describe the rule, not the individual takes. Never copy a user's note.`;

export const step = defineStep<LessonProposeInput, LessonProposeOutput>({
  id: LESSON_PROPOSE_STEP_ID,
  scope: 'film',
  input: InputSchema,
  output: LessonProposeOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      `Category: ${input.category}`,
      `Scope: ${input.scope.kind}${input.scope.id === null ? '' : ` ${input.scope.id}`}${input.scope.modelId === null ? '' : ` (model ${input.scope.modelId}, card ${input.scope.cardKind ?? 'any'})`}`,
      `Problems:\n${input.issues.map((i, n) => `${n + 1}. [${i.cardKind}, cause ${i.likelyCause ?? 'unknown'}] ${i.description ?? ''} → ${i.fixInstruction ?? ''}`).join('\n')}`,
      input.existing === null
        ? 'Existing lesson: none.'
        : `Existing lesson (id ${input.existing.id}): ${input.existing.text}\nReturn the same id if it already covers this, else a merged sentence.`,
    ].join('\n'),
  }),
  effort: 'low',
  maxTurns: 2,
});
