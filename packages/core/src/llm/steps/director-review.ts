// `director.review` (V12-T05, Q-V12-2, DL-118): one Claude pass over the whole film returning one batched fix list. Instructions inline;
// film scope; no tools. The step stores nothing; the user opens each fix target and decides (DL-50). The treatment summary is added when one exists (V5-T15).
import { DirectorReviewInputSchema, DirectorReviewOutputSchema, type DirectorReviewInput, type DirectorReviewOutput } from '@kine/schema';
import { storedTreatmentSummary } from '../../treatment/summary';
import { defineStep } from './define';

export const DIRECTOR_REVIEW_STEP_ID = 'director.review';

const INSTRUCTIONS = `You review a whole film in production for its director. You change nothing: you return one batched list of fixes that the director opens one by one and decides on.

Read the film context the user sends (brief, video type and profile rules, per-scene summaries, plan intent, sound plan summary, failed-review counts and the findings of the automatic checks) and return one JSON object that matches the schema:
- summary: two or three sentences on how the film stands against its brief.
- fixes: at most 30, the most useful first. Each fix has an area (story, shots, sound, pacing or rights), a target, the problem, the fix and a severity (major or minor).
- target: {"kind":"film","id":null} for the whole film, {"kind":"scene","id":<a scene id from the list>} or {"kind":"shot","id":<a shot id from the list>}. Use only ids from the lists.

Judge against the brief and the profile rules the user sends. Do not repeat a finding without adding something. Return no fix when nothing is wrong. Do not invent events, scenes or shots.`;

export const step = defineStep<DirectorReviewInput, DirectorReviewOutput>({
  id: DIRECTOR_REVIEW_STEP_ID,
  scope: 'film',
  session: 'fresh',
  input: DirectorReviewInputSchema,
  output: DirectorReviewOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input, env) => {
    const treatment = storedTreatmentSummary(env.projectRoot);
    const rules = (title: string, list: readonly string[]) => (list.length === 0 ? null : `${title}:\n${list.map((r) => `- ${r}`).join('\n')}`);
    const scenes = input.scenes.map((s, i) =>
      [
        `Scene ${i + 1} (id ${s.sceneId}): ${s.slugline ?? 'Untitled scene'}`,
        `  Summary: ${s.summary ?? 'none'}`,
        `  Plan: ${s.planIntent ?? 'no plan'}`,
        `  Sound: ${s.sound === null ? 'no sound plan' : `ambience ${s.sound.ambience}; music ${s.sound.musicState}; ${s.sound.silenceCount} silences`}`,
        `  Takes with a failed review: ${s.failedReviewCount}`,
      ].join('\n'),
    );
    const pacing = Object.entries(input.profile.pacing).map(([k, v]) => `${k}: ${v === null ? 'none' : v}`);
    return {
      user: [
        input.brief === null ? null : `Film brief: ${JSON.stringify(input.brief)}`,
        `Video type: ${input.videoType}`,
        treatment === undefined ? null : `Treatment:\n${treatment}`,
        rules('Shot rules', input.profile.shotRules),
        rules('Sound rules', input.profile.soundRules),
        rules('Pacing thresholds', pacing),
        rules('Checks', input.profile.checks),
        `Scenes:\n${scenes.length === 0 ? 'none' : scenes.join('\n')}`,
        input.scenesNotShown > 0 ? `${input.scenesNotShown} more scenes not shown` : null,
        input.findings.length === 0 ? 'Automatic findings: none' : `Automatic findings:\n${input.findings.map((f) => `- [${f.area}] ${f.message}`).join('\n')}`,
        `Shot ids: ${input.shotIds.join(', ') || 'none'}`,
      ]
        .filter((l): l is string => l !== null)
        .join('\n\n'),
    };
  },
  effort: 'high',
  maxTurns: 3,
  postValidate: (output, input) => {
    const scenes = new Set(input.sceneIds);
    const shots = new Set(input.shotIds);
    const problems: string[] = [];
    output.fixes.forEach((f, i) => {
      const { kind, id } = f.target;
      if (kind === 'film') {
        if (id !== null) problems.push(`fix ${i + 1} targets the film but gives an id`);
      } else if (id === null) problems.push(`fix ${i + 1} targets a ${kind} without an id`);
      else if (!(kind === 'scene' ? scenes : shots).has(id)) problems.push(`fix ${i + 1} names ${kind} ${id}, which does not exist`);
    });
    return problems;
  },
});
