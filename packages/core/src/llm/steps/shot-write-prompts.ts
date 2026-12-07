// `shot.writePrompts` (08 §7, V13-T02): Claude fills the structured ShotSpec (05 §5) of every shot of one scene in one call.
// Tools Read,Glob,Grep; max turns 6; effort high. Context: scene summary and the scene's shots (neighbours show as the list
// order); other scenes are never sent (08 §9). The specs are written with the node's `ready`; `prompt_override` is never touched.
import * as z from 'zod';
import { ShotSpecSchema } from '@kine/schema';
import { readCuts, writeCuts } from '../../domain/shot-cuts';
import { defineStep, TIMEOUT_EXTRACT_MS } from './define';

export const SHOT_WRITE_PROMPTS_STEP_ID = 'shot.writePrompts';

export const ShotWritePromptsInputSchema = z.strictObject({
  sceneId: z.string(),
  /** The scene's Shots node the run is recorded on. */
  nodeId: z.string(),
  slugline: z.string().nullable(),
  summary: z.string().nullable(),
  /** Characters a dialogue line may name (`speakerSubjectId`). */
  subjects: z.array(z.strictObject({ id: z.string(), name: z.string() })),
  /** The scene's shots in order, with the text each already has. */
  shots: z.array(z.strictObject({ shotId: z.string(), order: z.number().int(), durationSec: z.number(), prompt: z.string() })).min(1),
  /** The scene's other shots when only some are written: read-only context, never written (DL-131 (1)). */
  context: z.array(z.strictObject({ shotId: z.string(), order: z.number().int(), durationSec: z.number(), prompt: z.string() })).optional(),
});
export type ShotWritePromptsInput = z.infer<typeof ShotWritePromptsInputSchema>;

export const ShotWritePromptsOutputSchema = z.strictObject({
  shots: z.array(z.strictObject({ shotId: z.string(), spec: ShotSpecSchema })).min(1),
});
export type ShotWritePromptsOutput = z.infer<typeof ShotWritePromptsOutputSchema>;

const INSTRUCTIONS = `You write the structured fields of every shot of one scene for a film production tool.

Read the scene and its shots the user sends and return one JSON object that matches the schema: one entry per shot under "Shots" (same shotId, none missing, none added; never one for "Other shots (do not write)", which is context only), each with a "spec":
- subjectAction: who does what, in one or two plain sentences.
- shotSize, cameraAngle, cameraMovement, lens, lighting, mood, environment, sound, continuityNotes, negative: fill what the shot needs; null when nothing applies.
- dialogue: lines spoken in the shot. speakerSubjectId must be the id of a listed subject. Empty when nobody speaks.
- durationSec: the shot's listed duration.
- references: leave empty unless the user lists a reference.

Stay with what the scene and the shot text say. Do not add characters, places or events that are not there. Keep the film's visual style.`;

export const step = defineStep<ShotWritePromptsInput, ShotWritePromptsOutput>({
  id: SHOT_WRITE_PROMPTS_STEP_ID,
  scope: 'film',
  input: ShotWritePromptsInputSchema,
  output: ShotWritePromptsOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      input.slugline === null ? null : `Slugline: ${input.slugline}`,
      input.summary === null ? null : `Summary: ${input.summary}`,
      input.subjects.length === 0 ? null : `Subjects:\n${input.subjects.map((s) => `- ${s.id}: ${s.name}`).join('\n')}`,
      `Shots:\n${input.shots.map((s) => `- ${s.shotId} (shot ${s.order}, ${s.durationSec} s): ${s.prompt}`).join('\n')}`,
      input.context === undefined || input.context.length === 0 ? null : `Other shots (do not write):\n${input.context.map((s) => `- ${s.shotId} (shot ${s.order}, ${s.durationSec} s): ${s.prompt}`).join('\n')}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n\n'),
  }),
  effort: 'high',
  maxTurns: 6,
  timeoutMs: TIMEOUT_EXTRACT_MS,
  postValidate: (output, input) => {
    const want = new Set(input.shots.map((s) => s.shotId));
    const got = output.shots.map((s) => s.shotId);
    const known = new Set(input.subjects.map((s) => s.id));
    return [
      ...got.filter((id) => !want.has(id)).map((id) => `unknown shot ${id}`),
      ...[...want].filter((id) => !got.includes(id)).map((id) => `shot ${id} has no spec`),
      ...output.shots.flatMap((s) => s.spec.dialogue.filter((d) => !known.has(d.speakerSubjectId)).map((d) => `shot ${s.shotId}: dialogue names unknown subject ${d.speakerSubjectId}`)),
    ];
  },
  // The spec of each shot is stored with the node's `ready`; the duration stays the row's, the shot text is not touched.
  onSuccess: (tx, output, env) => {
    const durationOf = new Map(env.input.shots.map((s) => [s.shotId, s.durationSec]));
    for (const s of output.shots) {
      const spec = { ...s.spec, durationSec: durationOf.get(s.shotId) ?? s.spec.durationSec };
      tx.sqlite.prepare('UPDATE shot SET spec_json = ? WHERE id = ? AND scene_id = ?').run(JSON.stringify(spec), s.shotId, env.input.sceneId);
      const cuts = readCuts(tx.sqlite, s.shotId);
      if (cuts !== null && cuts.length === 1) {
        // DL-105 (3): a one-cut shot's cut follows the new spec.
        writeCuts(tx, s.shotId, [{ ...cuts[0]!, framing: spec.shotSize, angle: spec.cameraAngle, move: spec.cameraMovement, action: spec.subjectAction === '' ? cuts[0]!.action : spec.subjectAction, refs: spec.references }]);
      }
      env.project.events.emit([{ type: 'shot.upserted', entityId: s.shotId, data: { spec } }]);
    }
  },
});
