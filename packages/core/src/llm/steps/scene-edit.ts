// `scene.edit` (08 §7, S4-T05, W18/R2): Claude edits one scene before approval (text, characters, looks, location).
// Nothing is persisted by the step: the `scene.editWithClaude` command validates the output and applies it with the
// previous values stored for Undo. Characters and looks may only name subjects and looks listed in the input.
import { SceneEditInputSchema, SceneEditOutputSchema, type SceneEditInput, type SceneEditOutput } from '@kine/schema';
import { defineStep } from './define';

export const SCENE_EDIT_STEP_ID = 'scene.edit';

const INSTRUCTIONS = `You edit one scene of a film production tool at the user's request.

Read the scene and the list of available subjects, then return one JSON object that matches the schema:
- reply: one or two sentences telling the user what you changed.
- slugline, summary: include a field only when you change it (the full new text); leave it out to keep it.
- locationSubjectId: include only to change the location; the id of a location subject from the list, or null to clear it.
- characters: include only to change who is in the scene; the FULL list of the scene's characters, each with a subjectId from the list (kind character) and the lookId to use (one of that subject's looks, or null for its default).
Use only ids from the list. Do not invent subjects or looks. Plain text only.`;

export const step = defineStep<SceneEditInput, SceneEditOutput>({
  id: SCENE_EDIT_STEP_ID,
  scope: 'film',
  input: SceneEditInputSchema,
  output: SceneEditOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => {
    const s = input.scene;
    const lines = [
      `Scene slugline: ${s.slugline ?? '(none)'}`,
      `Scene summary: ${s.summary ?? '(none)'}`,
      `Location: ${s.location === null ? '(none)' : `${s.location.name} (${s.location.subjectId})`}`,
      `Characters: ${s.characters.length === 0 ? '(none)' : s.characters.map((c) => `${c.name} (${c.subjectId}, look ${c.lookId ?? 'default'})`).join('; ')}`,
      'Available subjects:',
      ...input.subjects.map((x) => `- ${x.name} (${x.subjectId}, ${x.kind}) looks: ${x.looks.length === 0 ? 'none' : x.looks.map((l) => `${l.name} (${l.lookId})`).join(', ')}`),
      `User request: ${input.request}`,
    ];
    return { user: lines.join('\n') };
  },
  postValidate(out, input) {
    const issues: string[] = [];
    const byId = new Map(input.subjects.map((x) => [x.subjectId, x]));
    if (out.locationSubjectId != null && byId.get(out.locationSubjectId)?.kind !== 'location') issues.push(`locationSubjectId ${out.locationSubjectId} is not a location subject in the list`);
    for (const c of out.characters ?? []) {
      const subj = byId.get(c.subjectId);
      if (subj?.kind !== 'character') issues.push(`character ${c.subjectId} is not a character subject in the list`);
      else if (c.lookId !== null && !subj.looks.some((l) => l.lookId === c.lookId)) issues.push(`look ${c.lookId} does not belong to ${c.subjectId}`);
    }
    return issues;
  },
  effort: 'medium',
  maxTurns: 3,
});
