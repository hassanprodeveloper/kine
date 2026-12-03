// `take.revise` (DL-99 (4), 08 §7): Claude rewrites only the parts of a take's prompt or spec that the chosen issues name,
// keeping the source params and refs and staying inside the capability card. The film preamble is prepended by the runner
// (scope film). The user's raw note never reaches this step: only the analysed issues' fix instructions.
import * as z from 'zod';
import { TakeReviseOutputSchema, type TakeReviseOutput } from '@kine/schema';
import { defineStep } from './define';

export const TAKE_REVISE_STEP_ID = 'take.revise';

export interface TakeReviseInput {
  nodeId: string;
  cardKind: string;
  /** The source take's prompt (empty when the card has none). */
  sourcePrompt: string;
  /** The source take's settings / ShotSpec parts, verbatim. */
  sourceSpec: Record<string, unknown>;
  issues: { category: string | null; description: string | null; fixInstruction: string }[];
  /** The model's capability card (limits the revise must respect). */
  capability: Record<string, unknown>;
}

const InputSchema: z.ZodType<TakeReviseInput> = z.strictObject({
  nodeId: z.string(),
  cardKind: z.string(),
  sourcePrompt: z.string(),
  sourceSpec: z.record(z.string(), z.unknown()),
  issues: z.array(z.strictObject({ category: z.string().nullable(), description: z.string().nullable(), fixInstruction: z.string() })),
  capability: z.record(z.string(), z.unknown()),
});

const INSTRUCTIONS = `You revise one generation request of a film production tool after the user chose which problems to fix.

You get the source prompt, the source settings, the chosen issues (each with a fix instruction) and the capability card of the model. Return one JSON object that matches the schema:
- prompt: the revised prompt, when an issue concerns the prompt. Change only what the issues name; keep everything else word for word.
- spec: only the settings keys an issue concerns, with their new values. Stay inside the capability card.
- changeNote: one sentence on what changed.
Give at least one of prompt or spec. Never add changes nobody asked for.`;

export const step = defineStep<TakeReviseInput, TakeReviseOutput>({
  id: TAKE_REVISE_STEP_ID,
  scope: 'film',
  input: InputSchema,
  output: TakeReviseOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      `Card kind: ${input.cardKind}`,
      `Source prompt: ${input.sourcePrompt}`,
      `Source settings: ${JSON.stringify(input.sourceSpec)}`,
      `Issues to fix:\n${input.issues.map((i, n) => `${n + 1}. [${i.category ?? 'uncategorised'}] ${i.description ?? ''} → ${i.fixInstruction}`).join('\n')}`,
      `Capability card: ${JSON.stringify(input.capability)}`,
    ].join('\n'),
  }),
  effort: 'medium',
  maxTurns: 4,
});
