// `script.write` (V14-T05, 08 §7; the command is `script.generate`): Claude writes a full script from the idea, its synopsis and
// acts. No tools; the longest text step, so the script-write timeout. The command saves the result as a new `script_version`.
import { ScriptWriteInputSchema, ScriptWriteOutputSchema, type ScriptWriteInput, type ScriptWriteOutput } from '@kine/schema';
import { defineStep, TIMEOUT_SCRIPT_WRITE_MS } from './define';
import { premiseLines } from './idea-expand';

export const SCRIPT_WRITE_STEP_ID = 'script.write';

const INSTRUCTIONS = `You write the script of a short film for a film production tool.

Read the idea the user sends and return one JSON object {"title": "...", "markdown": "..."}.
The markdown is the whole script in screenplay form: scene headings (INT./EXT. PLACE - TIME), action lines in the present tense and dialogue with the speaker's name above it.
Follow the acts in order and keep to the target length when one is given. Write only what can be filmed. Do not name studios, artists or franchises.`;

export const step = defineStep<ScriptWriteInput, ScriptWriteOutput>({
  id: SCRIPT_WRITE_STEP_ID,
  scope: 'film',
  input: ScriptWriteInputSchema,
  output: ScriptWriteOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      ...premiseLines(input.premise),
      input.logline === null ? null : `Logline: ${input.logline}`,
      input.synopsis === null ? null : `Synopsis: ${input.synopsis}`,
      input.acts.length === 0 ? null : `Acts:\n${input.acts.map((a, i) => `${i + 1}. ${a.name}: ${a.summary}`).join('\n')}`,
      input.skills.length === 0 ? null : `Skills picked: ${input.skills.join(', ')}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n'),
  }),
  effort: 'high',
  maxTurns: 3,
  timeoutMs: TIMEOUT_SCRIPT_WRITE_MS,
});
