// treatment.write (V5-T11, DL-121, Q-V5-5): one `treatment.write` run over the idea and/or the script, the film brief, the effective profile and the
// preferences. The step stores the file and the `draft` stage row in the run's transaction; a failed run stores nothing.
// With neither a premise nor a script the command is refused `no_source:` before any run.
import { readFileSync } from 'node:fs';
import {
  FilmBriefSchema,
  parseBenchmarkJson,
  parsePreferencesJson,
  parseStyleLockJson,
  type TreatmentWriteInput,
  type TreatmentWriteOutput,
  TreatmentWritePayloadSchema,
  TreatmentWriteResultSchema,
  type VideoType,
  IdeaActSchema,
} from '@kine/schema';
import { effectiveProfile } from '../../director/profiles';
import { styleLockText } from '../../domain/style';
import { KineErrorException, kineError } from '../../errors';
import { TREATMENT_SCRIPT_MAX_CHARS, TREATMENT_WRITE_STEP_ID } from '../../llm/steps/treatment-write';
import { resolveInside } from '../../storage/paths';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const command = defineCommand({
  type: 'treatment.write',
  payload: TreatmentWritePayloadSchema,
  result: TreatmentWriteResultSchema,
  stream: 'project',
  async handle(ctx) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    const idea = sqlite.prepare('SELECT node_id, premise, logline, synopsis, acts_json FROM idea LIMIT 1').get() as
      | { node_id: string; premise: string; logline: string | null; synopsis: string | null; acts_json: string | null }
      | undefined;
    const hasPremise = idea !== undefined && idea.premise.trim() !== '';
    const ver = sqlite
      .prepare('SELECT v.rel_path AS rel FROM project p JOIN script_version v ON v.id = p.script_current_version_id')
      .get() as { rel: string } | undefined;
    const fullText = ver === undefined ? '' : readFileSync(resolveInside(open.root, ver.rel), 'utf8');
    const hasScript = fullText.trim() !== '';
    if (!hasPremise && !hasScript) throw kineError('invalid_request', 'no_source: write the premise or the script first', { at: ctx.now });
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = hasPremise ? idea.node_id : (sqlite.prepare("SELECT id FROM node WHERE idem_key = 'script'").get() as { id: string } | undefined)?.id;
    if (node === undefined) throw kineError('invalid_request', 'no_source: the film has no script node', { at: ctx.now });

    const proj = sqlite.prepare('SELECT video_type AS v, preferences_json AS p, brief_json AS b, benchmark_json AS bm, style_lock_json AS l FROM project').get() as
      | { v: VideoType; p: string | null; b: string | null; bm: string | null; l: string | null }
      | undefined;
    const prefs = parsePreferencesJson(proj?.p ?? null);
    const profile = effectiveProfile(proj?.v ?? 'custom', prefs.profileOverrides);
    const brief = proj?.b == null ? null : FilmBriefSchema.safeParse(JSON.parse(proj.b));
    const f = prefs.fields;
    const lengthSec = num(f['lengthSec']?.value);
    const aspect = f['aspectRatio']?.value;
    const must = f['mustHaveShots']?.value;
    const acts = idea?.acts_json == null ? [] : (JSON.parse(idea.acts_json) as unknown[]).flatMap((a) => (IdeaActSchema.safeParse(a).success ? [IdeaActSchema.parse(a)] : []));
    const input: TreatmentWriteInput = {
      nodeId: node,
      idea: hasPremise ? { premise: idea.premise, logline: idea.logline, synopsis: idea.synopsis, acts } : null,
      script: hasScript ? { text: fullText.slice(0, TREATMENT_SCRIPT_MAX_CHARS), cut: fullText.length > TREATMENT_SCRIPT_MAX_CHARS } : null,
      brief: brief !== null && brief.success ? brief.data : null,
      videoType: profile.label,
      structureOptions: [...profile.structureOptions],
      defaultLengthSec: profile.defaultLengthSec,
      preferences: {
        lengthSec,
        aspectRatio: typeof aspect === 'string' ? aspect : null,
        mustHaveShots: Array.isArray(must) ? must.filter((s): s is string => typeof s === 'string') : typeof must === 'string' && must !== '' ? [must] : [],
      },
      benchmark: parseBenchmarkJson(proj?.bm ?? null),
      styleLock: styleLockText(parseStyleLockJson(proj?.l ?? null)),
      filmLengthSec: lengthSec ?? profile.defaultLengthSec,
    };
    const result = await ctx.engine.get('llmRunner').runStep<TreatmentWriteOutput>(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: TREATMENT_WRITE_STEP_ID, nodeId: node, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    if (result.runId === undefined) throw kineError('internal', 'the treatment run has no id', { at: ctx.now });
    return { runId: result.runId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
