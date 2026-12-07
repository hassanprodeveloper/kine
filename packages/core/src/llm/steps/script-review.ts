// `script.review` (V5-T05, Q-V5-7, DL-121): one Claude pass over the script (and the treatment when present) returning a short list of problems
// with suggestions. Instructions inline; film scope; no tools. The step stores nothing and rewrites nothing; the human decides (DL-50).
import { ScriptReviewInputSchema, ScriptReviewOutputSchema, type ScriptReviewInput, type ScriptReviewOutput } from '@kine/schema';
import { defineStep } from './define';

export const SCRIPT_REVIEW_STEP_ID = 'script.review';

const INSTRUCTIONS = `You are a script editor reviewing a film script for its director. You change nothing and you never rewrite the script: you name problems and suggest a direction for each. The director decides.

Read the context the user sends (the script, the treatment when there is one, the film brief, the video type and its structure options) and return one JSON object that matches the schema:
- summary: two or three sentences on how the script stands against its brief and treatment.
- problems: at most 30, the major ones first. Each has an area (structure, character, dialogue, pacing, clarity or continuity), a sceneNumber (the 1-based number of the scene it concerns, or null when it concerns the whole script), the problem, a suggestion and a severity (major or minor).
- Look for problems of structure, character, dialogue, pacing, clarity and continuity. Suggest what to change; never write replacement text for the script.

Do not repeat a problem without adding something. Return no problem when nothing is wrong. Do not invent events, characters or scenes.`;

export const step = defineStep<ScriptReviewInput, ScriptReviewOutput>({
  id: SCRIPT_REVIEW_STEP_ID,
  scope: 'film',
  input: ScriptReviewInputSchema,
  output: ScriptReviewOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => {
    const t = input.treatment;
    const treatment =
      t === null
        ? null
        : [
            'Treatment:',
            `  Logline: ${t.logline}`,
            `  Chosen structure: ${t.structure}`,
            `  Arc: setup: ${t.arc.setup}; turn: ${t.arc.turn}; ending: ${t.arc.ending}`,
            `  Beats:\n${t.beats.map((b) => `    - ${b.kind} at ${b.atSec}s: ${b.text}`).join('\n')}`,
          ].join('\n');
    return {
      user: [
        input.brief === null ? null : `Film brief: ${JSON.stringify(input.brief)}`,
        `Video type: ${input.videoType}`,
        input.structureOptions.length === 0 ? null : `Structure options for this type:\n${input.structureOptions.map((o) => `- ${o}`).join('\n')}`,
        treatment,
        input.scriptCut ? 'Note: the script is longer than the limit; only its first part is shown.' : null,
        `Script:\n${input.script}`,
      ]
        .filter((l): l is string => l !== null)
        .join('\n\n'),
    };
  },
  effort: 'high',
  maxTurns: 3,
  postValidate: (output, input) => {
    if (input.sceneCount === 0) return [];
    const problems: string[] = [];
    output.problems.forEach((p, i) => {
      if (p.sceneNumber !== null && p.sceneNumber > input.sceneCount) problems.push(`problem ${i + 1} names scene ${p.sceneNumber}, but the film has ${input.sceneCount} scenes`);
    });
    return problems;
  },
});
