// `look.derive` (V3-T05, DL-111): Claude proposes the six style-axis texts from a description, a reference image or both.
// Nothing is stored: the command returns them for the user to edit and lock (`style.lock`). Scope film.
import { LookDeriveInputSchema, LookDeriveOutputSchema, type LookDeriveInput, type LookDeriveOutput } from '@kine/schema';
import { defineStep } from './define';

export const LOOK_DERIVE_STEP_ID = 'look.derive';

const INSTRUCTIONS = `You describe the visual look of a film for a production tool.

Read the request (a description, a reference image, or both) and return one JSON object that matches the schema:
- axes: six short noun phrases, each under 120 characters, with these keys: lens, light, palette, filmLook, texture, pace.
  lens: the camera and lens feel. light: how the scene is lit. palette: the main colors. filmLook: the film stock or grade. texture: surface and grain. pace: the rhythm of cuts and movement.
Use concrete visual words. Never name an artist, a studio, a film or a franchise. Each phrase is reused word for word in later prompts, so it must read well on its own.`;

export const step = defineStep<LookDeriveInput, LookDeriveOutput>({
  id: LOOK_DERIVE_STEP_ID,
  scope: 'film',
  input: LookDeriveInputSchema,
  output: LookDeriveOutputSchema,
  instructions: INSTRUCTIONS,
  requires: { vision: true },
  buildContext: (input) => ({
    user: [
      input.description === undefined || input.description.trim() === '' ? null : `Description: ${input.description.trim()}`,
      input.image === undefined ? null : `Reference image (attached): ${input.image.relPath}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n'),
    attachments: input.image === undefined ? [] : [{ relPath: input.image.relPath, mime: input.image.mime, purpose: 'reference image for the look' }],
  }),
  effort: 'low',
  maxTurns: 3,
});
