// `idea.expand` (V14-T05, 08 §7): Claude turns the premise into a logline, a synopsis and acts. No tools. onSuccess stores them on
// the idea row in the run's own transaction. Backend-agnostic; the picked skills reach the run through the saved selection.
import { IdeaExpandInputSchema, IdeaExpandOutputSchema, type IdeaExpandInput, type IdeaExpandOutput } from '@kine/schema';
import { defineStep } from './define';

export const IDEA_EXPAND_STEP_ID = 'idea.expand';

const INSTRUCTIONS = `You develop the idea for a short film for a film production tool.

Read the premise and the optional genre, tone, target length and audience. Return one JSON object that matches the schema:
- logline: one sentence that names the protagonist, the goal and the obstacle.
- synopsis: a short paragraph that tells the whole story, including the ending.
- acts: the story in order. Each act has a name and a summary of what happens in it. Choose the number of acts that fits the target length.

Stay with the premise. Do not add a franchise, an artist or a studio name.`;

export const premiseLines = (p: IdeaExpandInput['premise']): string[] =>
  [
    `Premise: ${p.premise}`,
    p.genre === null ? null : `Genre: ${p.genre}`,
    p.tone === null ? null : `Tone: ${p.tone}`,
    p.targetLengthMin === null ? null : `Target length: ${p.targetLengthMin} minutes`,
    p.audience === null ? null : `Audience: ${p.audience}`,
  ].filter((l): l is string => l !== null);

export const step = defineStep<IdeaExpandInput, IdeaExpandOutput>({
  id: IDEA_EXPAND_STEP_ID,
  scope: 'film',
  input: IdeaExpandInputSchema,
  output: IdeaExpandOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({ user: [...premiseLines(input.premise), input.skills.length === 0 ? null : `Skills picked: ${input.skills.join(', ')}`].filter((l): l is string => l !== null).join('\n') }),
  effort: 'medium',
  maxTurns: 3,
  onSuccess(tx, out, env) {
    const now = env.now;
    tx.sqlite.prepare('UPDATE idea SET logline=?, synopsis=?, acts_json=?, updated_at=? WHERE id=?').run(out.logline, out.synopsis, JSON.stringify(out.acts), now, env.input.ideaId);
    const row = tx.sqlite.prepare('SELECT * FROM idea WHERE id = ?').get(env.input.ideaId) as Record<string, unknown>;
    const data = Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'id'));
    env.project.events.emit([{ type: 'idea.upserted', entityId: env.input.ideaId, data: data as never }]);
  },
});
