// `film.writeGuide` (DL-97 (4), plan §6.5): Claude expands the template guide into the film guide. Input is the brief,
// the preset fragments and the current guide; the output is checked for the six headings and the word cap. No tools,
// 3 turns, effort medium. On success rev N+1 is written with source `llm` (only while the guide is still the rev this
// run started from); on any failure the template stays. Backend-agnostic: no CLI flags here.
import * as z from 'zod';
import { FilmBriefSchema, FilmWriteGuideOutputSchema, GUIDE_HEADINGS, GUIDE_MAX_WORDS, type FilmWriteGuideOutput } from '@kine/schema';
import { writeGuideIn } from '../../film/guide';
import { defineStep } from './define';

export const FILM_WRITE_GUIDE_STEP_ID = 'film.writeGuide';

export const FilmWriteGuideInputSchema = z.strictObject({
  name: z.string(),
  brief: FilmBriefSchema,
  /** Preset fragments for the brief's type and style (`film/presets.ts`). */
  typeFragment: z.string(),
  styleFragment: z.string(),
  /** The guide this run expands (the template, or the last revision). */
  guide: z.string(),
  /** Its revision number: the run writes only while this is still the latest. */
  rev: z.number().int().positive(),
});
export type FilmWriteGuideInput = z.infer<typeof FilmWriteGuideInputSchema>;

const INSTRUCTIONS = `You write the film guide: a short markdown document that is sent with every later AI call for this film.

Read the brief, the preset fragments and the current guide. Return one JSON object {"markdown": "..."}.
The markdown starts with a "# Film guide: <name>" title, then exactly these six sections, in this order, each as a "## " heading:
${GUIDE_HEADINGS.map((h, i) => `${i + 1}. ## ${h}`).join('\n')}

Rules:
- At most ${GUIDE_MAX_WORDS} words in total.
- Write the look in concrete prompt words (camera, lens, light, palette, texture, rendering). Keep the current guide's facts about the film.
- Never name studios, artists or franchises.
- Do not add other sections.`;

export function wordCount(text: string): number {
  const t = text.trim();
  return t === '' ? 0 : t.split(/\s+/).length;
}

/** Issue texts for a guide that misses a heading, has them out of order, or is over the word cap. */
export function guideIssues(markdown: string): string[] {
  const issues: string[] = [];
  const found = markdown.split('\n').flatMap((l) => (l.startsWith('## ') ? [l.slice(3).trim()] : []));
  const missing = GUIDE_HEADINGS.filter((h) => !found.includes(h));
  if (missing.length > 0) issues.push(`missing headings: ${missing.map((h) => `"## ${h}"`).join(', ')}`);
  else if (GUIDE_HEADINGS.some((h, i) => found.indexOf(h) !== found.filter((f) => (GUIDE_HEADINGS as readonly string[]).includes(f)).indexOf(GUIDE_HEADINGS[i]!))) {
    issues.push(`headings must be in this order: ${GUIDE_HEADINGS.join(', ')}`);
  }
  const words = wordCount(markdown);
  if (words > GUIDE_MAX_WORDS) issues.push(`the guide has ${words} words; the maximum is ${GUIDE_MAX_WORDS}`);
  return issues;
}

export const step = defineStep<FilmWriteGuideInput, FilmWriteGuideOutput>({
  id: FILM_WRITE_GUIDE_STEP_ID,
  scope: 'film',
  input: FilmWriteGuideInputSchema,
  output: FilmWriteGuideOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      `Film name: ${input.name}`,
      `Brief: ${JSON.stringify(input.brief)}`,
      `Type fragment: ${input.typeFragment}`,
      `Style fragment: ${input.styleFragment}`,
      `Current guide:\n${input.guide}`,
    ].join('\n'),
  }),
  postValidate: (out) => guideIssues(out.markdown),
  effort: 'medium',
  maxTurns: 3,
  onSuccess(tx, out, env) {
    const n = (tx.sqlite.prepare('SELECT COUNT(*) AS n FROM guide_rev').get() as { n: number }).n;
    if (n !== env.input.rev) return; // the brief or the user changed the guide meanwhile: the newer one wins
    writeGuideIn(tx, env.project.root, out.markdown.trim() + '\n', 'llm', env.now);
  },
});
