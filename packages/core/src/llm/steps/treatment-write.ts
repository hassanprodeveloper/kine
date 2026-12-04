// `treatment.write` (V5-T11, DL-121, Q-V5-5): Claude drafts the treatment from the idea and/or the script, the video-type profile and the
// user's preferences. Instructions inline; film scope; no tools. The step stores the file and the `draft` stage row in the run's transaction.
import { TreatmentWriteInputSchema, TreatmentWriteOutputSchema, type TreatmentWriteInput, type TreatmentWriteOutput } from '@kine/schema';
import { moveStage } from '../../stages/repo';
import { writeTreatment } from '../../treatment/store';
import { defineStep } from './define';

export const TREATMENT_WRITE_STEP_ID = 'treatment.write';
/** Script text sent to the step is cut here (Q-V5-5). */
export const TREATMENT_SCRIPT_MAX_CHARS = 120_000;

const INSTRUCTIONS = `You write the treatment of one film for a film production tool. The treatment is the plan the script and the shots are checked against.

Read the film context the user sends and return one JSON object that matches the schema:
- structures: three distinct ways to tell this film, each with a name, a short outline and the reason it could work. When the user lists structure options for the video type, use them as the three; otherwise propose three of your own.
- chosenIndex and chosenReason: pick one structure and say why it is the best for this film.
- logline, subject, goal: one subject and one goal. Do not split the film over two protagonists or two aims.
- openingQuestion and endingAnswer: the film opens on one question and the ending answers that question.
- arc: setup, turn and ending, one short paragraph each. The film has one turn.
- benchmark: when the user sends a benchmark note, say what to learn from it and what to avoid; otherwise null.
- shotList: the shots the film needs, each with a reason it is in the film and the index of the beat it serves (beatIndex, a position in beats, or null).
- beats: the beat sheet in time order. Start with a hook early in the film. Each beat has a kind (hook, setup, turn, climax, ending, other), a time in seconds from the start (atSec) and a short text. Keep every atSec inside the film length when the user gives one.

Use the idea and the script the user sends as they are; do not invent characters, places or events they do not support. Respect the preferences and the must-have shots. Give a reason for every shot.`;

function lines(input: TreatmentWriteInput): string {
  const p = input.preferences;
  const parts: (string | null)[] = [
    input.idea === null
      ? null
      : [
          `Idea premise: ${input.idea.premise}`,
          input.idea.logline === null ? null : `Idea logline: ${input.idea.logline}`,
          input.idea.synopsis === null ? null : `Idea synopsis: ${input.idea.synopsis}`,
          input.idea.acts.length === 0 ? null : `Idea acts:\n${input.idea.acts.map((a) => `- ${a.name}: ${a.summary}`).join('\n')}`,
        ]
          .filter((l): l is string => l !== null)
          .join('\n'),
    input.script === null ? null : `Script${input.script.cut ? ` (cut to the first ${TREATMENT_SCRIPT_MAX_CHARS.toLocaleString('en-US')} characters)` : ''}:\n${input.script.text}`,
    input.brief === null ? null : `Film brief: ${JSON.stringify(input.brief)}`,
    `Video type: ${input.videoType}`,
    input.structureOptions.length === 0 ? null : `Structure options:\n${input.structureOptions.map((s) => `- ${s}`).join('\n')}`,
    input.defaultLengthSec === null ? null : `Default length: ${input.defaultLengthSec} s`,
    p.lengthSec === null ? null : `Preferred length: ${p.lengthSec} s`,
    p.aspectRatio === null ? null : `Aspect ratio: ${p.aspectRatio}`,
    p.mustHaveShots.length === 0 ? null : `Must-have shots:\n${p.mustHaveShots.map((s) => `- ${s}`).join('\n')}`,
    input.benchmark === null ? null : `Benchmark note. Learn: ${input.benchmark.learn || 'none'}. Avoid: ${input.benchmark.avoid || 'none'}.`,
    input.styleLock,
  ];
  return parts.filter((l): l is string => l !== null).join('\n\n');
}

export const step = defineStep<TreatmentWriteInput, TreatmentWriteOutput>({
  id: TREATMENT_WRITE_STEP_ID,
  scope: 'film',
  input: TreatmentWriteInputSchema,
  output: TreatmentWriteOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({ user: lines(input) }),
  effort: 'high',
  maxTurns: 3,
  postValidate: ({ treatment }, input) => {
    const issues: string[] = [];
    treatment.beats.forEach((b, i) => {
      if (input.filmLengthSec !== null && b.atSec > input.filmLengthSec) issues.push(`beat ${i} is at ${b.atSec} s, after the film length of ${input.filmLengthSec} s`);
    });
    treatment.shotList.forEach((s, i) => {
      if (s.beatIndex !== null && (s.beatIndex < 0 || s.beatIndex >= treatment.beats.length)) issues.push(`shot ${i} names beat ${s.beatIndex}, which is not in the beat sheet`);
    });
    return issues;
  },
  onSuccess(tx, out, env) {
    const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
    writeTreatment(env.project, out.treatment, 'llm', env.now);
    moveStage(tx.orm, { projectId: row.id, now: env.now, emit: (i) => env.project.events.emit(i) }, { subjectType: 'project', subjectId: row.id, stage: 'treatment', status: 'draft', eventReason: 'engine' });
  },
});
