// `filmContext.update` (V17-T11, 08 §7, 08 §8): Claude proposes the next film.md from the current text, the brief, the
// approved scenes and the locked looks. No tools, 3 turns, effort low. The step stores nothing: the user reads the run
// result (`llm.runResult`) and the `filmContext.update` command in `write` mode stores the accepted text.
import * as z from 'zod';
import { defineStep } from './define';

export const FILM_CONTEXT_UPDATE_STEP_ID = 'filmContext.update';

export const FilmContextUpdateInputSchema = z.strictObject({
  /** `context/film.md` as it is now; empty before the first revision. */
  current: z.string(),
  /** The film brief as JSON text (`project.brief_json`), or empty. */
  brief: z.string(),
  scenes: z.array(z.strictObject({ number: z.number().int().positive(), slugline: z.string(), summary: z.string() })),
  looks: z.array(z.strictObject({ subject: z.string(), look: z.string() })),
});
export type FilmContextUpdateInput = z.infer<typeof FilmContextUpdateInputSchema>;

export const FilmContextUpdateOutputSchema = z.strictObject({ markdown: z.string(), changeSummary: z.string() });
export type FilmContextUpdateOutput = z.infer<typeof FilmContextUpdateOutputSchema>;

const INSTRUCTIONS = `You update the film context: the short markdown file "film.md" that is sent with every later AI call for this film.

Read the current film.md, the brief, the approved scenes and the locked looks. Return one JSON object {"markdown": "...", "changeSummary": "..."}.
- "markdown" is the whole new film.md. Keep its sections: Logline & world, Visual style, Cast & things, Continuity rules, Scenes, Lessons.
- Add what the approved scenes and locked looks now settle; keep what is still true; drop nothing the user wrote without a reason.
- Stay under 2000 words in total.
- Never rewrite or repeat the film guide; it is separate and is not yours to change.
- "changeSummary" is one or two plain sentences on what changed.`;

export const step = defineStep<FilmContextUpdateInput, FilmContextUpdateOutput>({
  id: FILM_CONTEXT_UPDATE_STEP_ID,
  scope: 'film',
  input: FilmContextUpdateInputSchema,
  output: FilmContextUpdateOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      `Current film.md:\n${input.current === '' ? '(none yet)' : input.current}`,
      `Brief: ${input.brief === '' ? '(none)' : input.brief}`,
      `Approved scenes:\n${input.scenes.length === 0 ? '(none)' : input.scenes.map((s) => `- S${String(s.number).padStart(3, '0')} ${s.slugline}: ${s.summary}`).join('\n')}`,
      `Locked looks:\n${input.looks.length === 0 ? '(none)' : input.looks.map((l) => `- ${l.subject}: ${l.look}`).join('\n')}`,
    ].join('\n\n'),
  }),
  postValidate: (out) => (out.markdown.trim() === '' ? ['the film context is empty'] : []),
  effort: 'low',
  maxTurns: 3,
});
