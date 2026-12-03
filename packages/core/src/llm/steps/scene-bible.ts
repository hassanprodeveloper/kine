// `scene.bible` (V6-T11, Q-V6-2/3): Claude drafts one scene's bible (place, time, weather, light, who is present, what carries over)
// from this scene only. Instructions inline; film scope; no tools. Nothing is stored by the step; `scene.writeBible` stores the result.
import { SceneBibleInputSchema, SceneBibleOutputSchema, type SceneBibleInput, type SceneBibleOutput } from '@kine/schema';
import { sceneConstantsBlock } from '../../scene/bible';
import { defineStep } from './define';

export const SCENE_BIBLE_STEP_ID = 'scene.bible';

const INSTRUCTIONS = `You write the scene bible of one scene for a film production tool. The bible lists the facts that stay the same in every shot of the scene.

Read the scene the user sends and return one JSON object that matches the schema:
- bible.place, bible.time, bible.weather, bible.light: one short phrase each (under 200 characters) with concrete, observable facts a camera could show.
- bible.present: everyone visible in the scene. Use the subject id from the list when the person is one of the listed subjects; use null for someone who is not listed.
- bible.carriesOver: what continues from the previous scene (wardrobe, props, injuries, light), one short item each. Use the previous bible the user sends. Leave it empty when there is no previous scene or nothing continues.

Write only what the scene text supports. When the text does not say, choose the plainest fact that fits it and do not invent events, characters or objects.`;

export const step = defineStep<SceneBibleInput, SceneBibleOutput>({
  id: SCENE_BIBLE_STEP_ID,
  scope: 'film',
  input: SceneBibleInputSchema,
  output: SceneBibleOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      input.slugline === null ? null : `Slugline: ${input.slugline}`,
      input.summary === null ? null : `Summary: ${input.summary}`,
      input.text === null ? null : `Scene text:\n${input.text}`,
      input.subjects.length === 0
        ? null
        : `Subjects linked to the scene:\n${input.subjects.map((s) => `- ${s.subjectId} | ${s.name} (${s.kind})${s.description === '' ? '' : `: ${s.description}`}`).join('\n')}`,
      input.previousBible === null ? null : `Previous scene's bible:\n${sceneConstantsBlock(input.previousBible)}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n\n'),
  }),
  effort: 'medium',
  maxTurns: 3,
  postValidate: (output, input) => {
    const known = new Set(input.subjects.map((s) => s.subjectId));
    return output.bible.present.filter((p) => p.subjectId !== null && !known.has(p.subjectId)).map((p) => `present "${p.name}" names subject ${p.subjectId}, which is not in the subject list`);
  },
});
