// `sound.plan` (V12-T09, Q-V12-2): Claude drafts one scene's sound plan from this scene only. Instructions inline; film scope; no tools.
// Nothing is stored by the step and no audio is generated; `scene.writeSoundPlan` stores the result.
import { SoundPlanInputSchema, SoundPlanOutputSchema, type SoundPlanInput, type SoundPlanOutput } from '@kine/schema';
import { defineStep } from './define';

export const SOUND_PLAN_STEP_ID = 'sound.plan';

const INSTRUCTIONS = `You write the sound plan of one scene for a film production tool. The plan is a table the director reviews; no audio is made from it.

Read the scene the user sends and return one JSON object that matches the schema:
- plan.entries: one concrete entry for every cut of every shot, naming what is heard for the action visible in that cut (shotId and cutOrd as listed). Describe sounds a person could hear, not feelings.
- plan.ambience: the bed that runs under the scene, one short phrase. plan.foley: the few recurring physical sounds, at most 8.
- plan.music: the music state for this scene (none, enter, hold, swell or exit) with a short note. Use the previous scene's state the user sends so the music continues sensibly.
- plan.silences and plan.transitions (j_cut, l_cut): add them only where the sound rules or the scene call for them. Leave them empty otherwise.
- plan.isTurn: true only when this is the story's turning scene; otherwise false.

Use only shot ids and cut numbers from the list. Follow the sound rules when the user sends any. Do not invent events the scene does not show.`;

export const step = defineStep<SoundPlanInput, SoundPlanOutput>({
  id: SOUND_PLAN_STEP_ID,
  scope: 'film',
  input: SoundPlanInputSchema,
  output: SoundPlanOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      input.slugline === null ? null : `Slugline: ${input.slugline}`,
      input.summary === null ? null : `Summary: ${input.summary}`,
      input.bible === null ? null : `Scene bible:\n${input.bible}`,
      `Shots and cuts:\n${input.shots
        .map((s) => `Shot ${s.shotId}\n${s.cuts.map((c) => `- cut ${c.ord} (${c.startSec}s-${c.endSec}s): ${c.action}${c.dialogue === null ? '' : ` | dialogue: ${c.dialogue}`}`).join('\n')}`)
        .join('\n')}`,
      input.soundRules.length === 0 ? null : `Sound rules:\n${input.soundRules.map((r) => `- ${r}`).join('\n')}`,
      input.previousMusicState === null ? null : `Previous scene's music state: ${input.previousMusicState}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n\n'),
  }),
  effort: 'medium',
  maxTurns: 3,
  postValidate: (output, input) => {
    const cuts = new Map(input.shots.map((s) => [s.shotId, new Set(s.cuts.map((c) => c.ord))]));
    const problems: string[] = [];
    const check = (where: string, shotId: string, ord?: number) => {
      const set = cuts.get(shotId);
      if (set === undefined) problems.push(`${where} names shot ${shotId}, which is not in this scene`);
      else if (ord !== undefined && !set.has(ord)) problems.push(`${where} names cut ${ord} of shot ${shotId}, which does not exist`);
    };
    const { plan } = output;
    for (const e of plan.entries) check('an entry', e.shotId, e.cutOrd);
    for (const s of plan.silences) check('a silence', s.shotId, s.cutOrd);
    for (const t of plan.transitions) { check('a transition', t.fromShotId); check('a transition', t.toShotId); }
    const covered = new Set(plan.entries.map((e) => `${e.shotId}:${e.cutOrd}`));
    for (const s of input.shots) for (const c of s.cuts) if (!covered.has(`${s.shotId}:${c.ord}`)) problems.push(`cut ${c.ord} of shot ${s.shotId} has no entry`);
    return problems;
  },
});
