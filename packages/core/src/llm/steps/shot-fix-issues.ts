// `shot.fixIssues` (DL-131 (2), 08 §7): Claude rewrites only the ShotSpec fields the chosen issues name, inside the model's
// capability card. Film preamble prepended (scope film), no tools, on press only (DL-50). The command merges the patch;
// the step writes nothing. `durationSec`, `references` and `prompt_override` are never touched.
import * as z from 'zod';
import { ShotFixIssueSchema, ShotSpecSchema } from '@kine/schema';
import { defineStep } from './define';

export const SHOT_FIX_ISSUES_STEP_ID = 'shot.fixIssues';

/** Spec keys a fix may never change (DL-131 (2)). */
export const FIX_FORBIDDEN_FIELDS = ['durationSec', 'references'] as const;

export const ShotFixIssuesInputSchema = z.strictObject({
  shotId: z.string(),
  /** The scene's Shots node the run is recorded on. */
  nodeId: z.string(),
  specJson: z.string(),
  promptOverride: z.string().nullable(),
  issues: z.array(ShotFixIssueSchema).min(1),
  /** The spec fields the issues name (`field`, or the field's name in the message); a patch may touch only these. */
  fixableFields: z.array(z.string()),
  capability: z.looseObject({ promptMaxChars: z.number() }),
  subjects: z.array(z.strictObject({ id: z.string(), name: z.string() })),
});
export type ShotFixIssuesInput = z.infer<typeof ShotFixIssuesInputSchema>;

export const ShotFixIssuesOutputSchema = z.strictObject({
  spec: ShotSpecSchema.partial(),
  overrideProposal: z.string().optional(),
  unresolved: z.array(z.strictObject({ message: z.string(), reason: z.string() })),
});
export type ShotFixIssuesOutput = z.infer<typeof ShotFixIssuesOutputSchema>;

const INSTRUCTIONS = `You fix problems in one shot of a film production tool after the user chose which problems to fix.

You get the shot's structured fields (JSON), its custom prompt if it has one, the chosen issues, the fields you may change and the capability card of the model. Return one JSON object that matches the schema:
- spec: only the fields you change, with their new values. Change only fields listed under "Fields you may change"; every other field stays as it is. Never include durationSec or references. A dialogue line's speakerSubjectId must be the id of a listed subject.
- overrideProposal: only when the shot has a custom prompt that an issue concerns: the corrected custom prompt, within the character limit. Leave it out otherwise.
- unresolved: one entry (message, reason) for each issue you could not fix, with the reason in one sentence. Empty when every issue is fixed.
Never add changes nobody asked for. Keep the film's visual style.`;

export const step = defineStep<ShotFixIssuesInput, ShotFixIssuesOutput>({
  id: SHOT_FIX_ISSUES_STEP_ID,
  scope: 'film',
  input: ShotFixIssuesInputSchema,
  output: ShotFixIssuesOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      `Shot fields: ${input.specJson}`,
      input.promptOverride === null ? null : `Custom prompt: ${input.promptOverride}`,
      `Issues to fix:\n${input.issues.map((i, n) => `${n + 1}. [${i.source}${i.code === undefined ? '' : ` ${i.code}`}] ${i.message}${i.field === undefined ? '' : ` (field: ${i.field})`}`).join('\n')}`,
      `Fields you may change: ${input.fixableFields.join(', ') || 'none'}`,
      `Capability card: ${JSON.stringify(input.capability)}`,
      input.subjects.length === 0 ? null : `Subjects:\n${input.subjects.map((s) => `- ${s.id}: ${s.name}`).join('\n')}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n\n'),
  }),
  effort: 'medium',
  maxTurns: 3,
  postValidate: (output, input) => {
    const known = new Set(input.subjects.map((s) => s.id));
    const allowed = new Set(input.fixableFields);
    return [
      ...FIX_FORBIDDEN_FIELDS.filter((k) => k in output.spec).map((k) => `${k} must not be changed`),
      ...Object.keys(output.spec).filter((k) => !(FIX_FORBIDDEN_FIELDS as readonly string[]).includes(k) && !allowed.has(k)).map((k) => `${k} is not named by any issue`),
      ...(output.spec.dialogue ?? []).filter((d) => !known.has(d.speakerSubjectId)).map((d) => `dialogue names unknown subject ${d.speakerSubjectId}`),
      ...(output.overrideProposal !== undefined && input.promptOverride === null ? ['overrideProposal given but the shot has no custom prompt'] : []),
      ...(output.overrideProposal !== undefined && output.overrideProposal.length > input.capability.promptMaxChars ? [`overrideProposal is over ${input.capability.promptMaxChars} characters`] : []),
    ];
  },
});
