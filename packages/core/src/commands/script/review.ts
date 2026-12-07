// script.review (V5-T05, DL-121): one `script.review` run over the current script and the treatment when present, returned as is. Nothing is
// stored but the `llm_run` and its result file; the script and its versions are not touched and no stage moves. No script → `no_script:`.
import { readFileSync } from 'node:fs';
import {
  FilmBriefSchema,
  parsePreferencesJson,
  SCRIPT_REVIEW_MAX_CHARS,
  ScriptReviewPayloadSchema,
  ScriptReviewResultSchema,
  type ScriptReviewInput,
  type ScriptReviewOutput,
  type VideoType,
} from '@kine/schema';
import { effectiveProfile } from '../../director/profiles';
import { KineErrorException, kineError } from '../../errors';
import { SCRIPT_REVIEW_STEP_ID } from '../../llm/steps/script-review';
import type { ProjectDb } from '../../project/db';
import { resolveInside } from '../../storage/paths';
import { readTreatment } from '../../treatment/store';
import { defineCommand } from '../define';
import { openUnlockedProject } from './paste';

type Sqlite = ProjectDb['sqlite'];

/** Reads the review context (current script, treatment, brief, type). Returns null when the film has no script version. */
export function buildScriptReviewInput(sqlite: Sqlite, root: string, nodeId: string): ScriptReviewInput | null {
  const ver = sqlite
    .prepare('SELECT v.rel_path AS rel FROM script_version v LEFT JOIN project p ON p.script_current_version_id = v.id ORDER BY (p.script_current_version_id IS NOT NULL) DESC, v.version DESC LIMIT 1')
    .get() as { rel: string } | undefined;
  if (ver === undefined) return null;
  const full = readFileSync(resolveInside(root, ver.rel), 'utf8');
  const proj = sqlite.prepare('SELECT video_type AS v, preferences_json AS p, brief_json AS b FROM project').get() as { v: VideoType; p: string | null; b: string | null } | undefined;
  const prefs = parsePreferencesJson(proj?.p ?? null);
  const profile = effectiveProfile(proj?.v ?? 'custom', prefs.profileOverrides);
  const brief = proj?.b == null ? null : FilmBriefSchema.safeParse(JSON.parse(proj.b));
  const file = readTreatment(root);
  const sceneCount = (sqlite.prepare('SELECT COUNT(*) AS n FROM scene').get() as { n: number }).n;
  return {
    nodeId,
    script: full.slice(0, SCRIPT_REVIEW_MAX_CHARS),
    scriptCut: full.length > SCRIPT_REVIEW_MAX_CHARS,
    sceneCount,
    treatment:
      file === null
        ? null
        : { logline: file.treatment.logline, structure: file.treatment.structures[file.treatment.chosenIndex]?.name ?? '', arc: file.treatment.arc, beats: file.treatment.beats },
    brief: brief !== null && brief.success ? brief.data : null,
    videoType: profile.label,
    structureOptions: [...profile.structureOptions],
  };
}

export const command = defineCommand({
  type: 'script.review',
  payload: ScriptReviewPayloadSchema,
  result: ScriptReviewResultSchema,
  stream: 'project',
  async handle(ctx) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = sqlite.prepare("SELECT id FROM node WHERE idem_key = 'script' OR type = 'script' ORDER BY (idem_key = 'script') DESC, created_at, id LIMIT 1").get() as { id: string } | undefined;
    const input = buildScriptReviewInput(sqlite, open.root, node?.id ?? '');
    if (input === null) throw kineError('invalid_request', 'no_script: the film has no script to review', { at: ctx.now });
    if (node === undefined) throw kineError('invalid_request', 'the film has no script node', { at: ctx.now });
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SCRIPT_REVIEW_STEP_ID, nodeId: node.id, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    if (result.runId === undefined) throw kineError('internal', 'the review run has no id', { at: ctx.now });
    return { runId: result.runId, review: result.output as ScriptReviewOutput };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
