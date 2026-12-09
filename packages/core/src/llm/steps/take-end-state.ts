// `take.endState` (V8-T11, DL-119): Claude reads the last frame of one shot video take and writes how the shot ends (pose, position,
// light, props) so the next shot can carry it on. Runs only when the user presses the button (DL-50). Film scope, vision; the command stores it.
import * as z from 'zod';
import { TakeEndStateOutputSchema, type TakeEndStateOutput } from '@kine/schema';
import { defineStep } from './define';

export const TAKE_END_STATE_STEP_ID = 'take.endState';

export interface TakeEndStateInput {
  nodeId: string;
  /** Project-relative path of the take's last-frame image. */
  lastFrameRelPath: string;
  subjectAction: string;
  /** The `action` of the shot's last cut; null when the shot has no cut text. */
  lastCutAction: string | null;
  subjectNames: string[];
}

const InputSchema: z.ZodType<TakeEndStateInput> = z.strictObject({
  nodeId: z.string(),
  lastFrameRelPath: z.string().min(1),
  subjectAction: z.string(),
  lastCutAction: z.string().nullable(),
  subjectNames: z.array(z.string()),
});

const INSTRUCTIONS = `You describe how one shot of a film ends, from its last frame.

The attached image is the final frame of the shot's video. The shot's action and the action of its last cut say what was meant to happen; the subject names say who is in it. Read the image and describe only what is visible.
Return one JSON object that matches the schema: { "endState": { pose, position, light, props } }.
- pose: how the main subject stands, sits or moves in the last frame, in one short phrase.
- position: where the subject is in the frame and the setting, in one short phrase.
- light: the light in the last frame (direction, quality, colour), in one short phrase.
- props: the objects visible that the subject holds or that matter to the next shot (at most 10, each a short phrase); an empty list when there are none.
Never invent what the frame does not show.`;

export const step = defineStep<TakeEndStateInput, TakeEndStateOutput>({
  id: TAKE_END_STATE_STEP_ID,
  scope: 'film',
  session: 'fresh',
  input: InputSchema,
  output: TakeEndStateOutputSchema,
  instructions: INSTRUCTIONS,
  requires: { vision: true },
  buildContext: (input) => ({
    user: [
      `Shot action: ${input.subjectAction}`,
      input.lastCutAction === null ? null : `Last cut action: ${input.lastCutAction}`,
      input.subjectNames.length === 0 ? null : `Subjects: ${input.subjectNames.join(', ')}`,
      `Last frame: ${input.lastFrameRelPath}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n'),
    attachments: [{ relPath: input.lastFrameRelPath, mime: 'image/png', purpose: 'last frame of the take' }],
  }),
  effort: 'low',
  maxTurns: 4,
});
