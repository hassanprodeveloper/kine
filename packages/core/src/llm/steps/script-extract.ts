// `script.extract` (08 §7): approved script text -> scenes + subjects. Tools none, max turns 3, effort high,
// timeout 300 s (P10-h). Context is the script text only: no film.md yet (08 §9). Backend-agnostic: no CLI flags here.
import {
  FilmBriefSchema,
  ScriptExtractInputSchema,
  ScriptExtractOutputSchema,
  sceneMissing,
  subjectMissing,
  type ScriptExtractInput,
  type ScriptExtractOutput,
} from '@kine/schema';
import { readFileSync } from 'node:fs';
import { ulid } from 'ulid';
import { readTreatment } from '../../treatment/store';
import { buildFilmMarkdown, orderedScenes, writeFilmContext } from '../../context/film';
import { extractSubjects, persistSubjects } from '../../domain/extract-subjects';
import { orderKeysBetween } from '../../domain/order-key';
import { IMPLICIT_SEQUENCE_ID, syncSequences } from '../../domain/sequences';
import { cutSceneTexts } from '../../domain/scene-text';
import { approvedScriptVersionId } from '../../domain/script-version';
import type { SqliteDb } from '../../db/sqlite';
import type { OpenProject } from '../../project/service';
import { moveStage, recomputeScenesStage } from '../../stages/repo';
import { resolveInside } from '../../storage/paths';
import { slugify } from '../../storage/slug';
import type { RunStepCtx, StepRunResult, StepRunner } from '../runner';
import { defineStep, TIMEOUT_EXTRACT_MS } from './define';
import { mergeExtractResults, splitScriptIntoChunks } from './script-extract-chunks';

export const SCRIPT_EXTRACT_STEP_ID = 'script.extract';

const INSTRUCTIONS = `You extract the structure of a screenplay for a film production tool.

Read the script the user sends and return one JSON object that matches the schema:
- sequences: group the scenes into a few sequences (a run of consecutive scenes, e.g. an act or a place). Each has a "title", an "actLabel" (or null), a short "summary" (or null) and "sceneNumbers". Every scene is in exactly one sequence, in order, with no gaps or overlaps. When the user message begins with a treatment, follow its structure and beats. When the script has no natural groups, return one sequence.
- scenes: every scene in script order. "number" counts from 1. Copy the slugline as written. "summary" is one short factual paragraph of what happens. "characters" lists the names of the characters who appear. "location" is the place. "estDurationSec" is your estimate of the screen time in seconds. "dialogue" lists the spoken lines in order with the speaker, the text and the parenthetical.
- subjects: every character, prop and location that matters, each with the number of the first scene it appears in.

Never invent names, scenes or locations: only those the script states. For each character fill role, ageRange, look, personality and voiceDescription: use what the script states, and when a field is not stated, infer it from the scenes, dialogue, genre and tone, consistent with the rest of the script. List the names of the fields you inferred in "inferred" (an empty list when all are stated). For a location or prop fill look the same way; leave its other fields null. Use null only when nothing in the script supports a value.`;

/** The scene folder slug: the slugline without its INT./EXT. prefix, else the location, else `scene` (10 §3). */
export function sceneSlug(scene: { slugline: string | null; location: string | null }): string {
  const fromSlugline = (scene.slugline ?? '').replace(/^\s*(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\s*\/\s*E\.?|INT\.?|EXT\.?)\s*/i, '');
  const s = slugify(fromSlugline === '' ? (scene.location ?? '') : fromSlugline);
  return s === 'untitled' ? 'scene' : s;
}

/** `S{NNN}_{slug}`, number zero-padded to 3 (10 §3), fixed at creation (02 `scene.folder_name`). */
export const sceneFolderName = (n: number, scene: { slugline: string | null; location: string | null }): string =>
  `S${String(n).padStart(3, '0')}_${sceneSlug(scene)}`;

export interface PersistedExtraction {
  sceneIds: string[];
  /** Computed in code from the null fields (P10-f), per scene in order, and per subject. */
  sceneMissing: string[][];
  subjectMissing: string[][];
  /** Plain-text warnings (a rejected sequence proposal). */
  warnings: string[];
}

const TREATMENT_MAX_CHARS = 2000;

/** The treatment as context for sequence planning (Q-V5-9: at most 2,000 characters). */
export function treatmentSummary(root: string): string | undefined {
  const file = readTreatment(root);
  if (file === null) return undefined;
  const t = file.treatment;
  const text = [
    `Treatment. Logline: ${t.logline}`,
    `Structure: ${t.structures[t.chosenIndex]?.name ?? ''}`,
    `Arc: setup: ${t.arc.setup} Turn: ${t.arc.turn} Ending: ${t.arc.ending}`,
    `Beats: ${t.beats.map((b) => `${b.kind} (${b.atSec}s) ${b.text}`).join('; ')}`,
  ].join('\n');
  return text.slice(0, TREATMENT_MAX_CHARS);
}

/** The scene-number runs of a valid proposal (a partition into contiguous runs in order), else null. */
function validRuns(seqs: ScriptExtractOutput['sequences'], numbers: number[]): number[][] | null {
  if (seqs === undefined || seqs.length === 0) return null;
  const flat = seqs.flatMap((q) => q.sceneNumbers);
  if (seqs.some((q) => q.sceneNumbers.length === 0) || flat.length !== numbers.length || flat.some((n, i) => n !== numbers[i])) return null;
  return seqs.map((q) => q.sceneNumbers);
}

/** The approved script's markdown, '' when there is no version or its file is missing (scene text then stays NULL). */
function readScriptText(project: OpenProject, sqlite: SqliteDb, versionId: string | null): string {
  if (versionId === null) return '';
  const v = sqlite.prepare('SELECT rel_path FROM script_version WHERE id = ?').get(versionId) as { rel_path: string } | undefined;
  if (v === undefined) return '';
  try {
    return readFileSync(resolveInside(project.root, v.rel_path), 'utf8');
  } catch (e) {
    // Only a missing file degrades to NULL scene text; a permission, path or IO error is a real failure.
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw e;
  }
}

/**
 * Writes the scene rows (in order, fractional keys, fixed folders), the subjects with their sheet nodes, scene links, dialogue lines, and film.md v1 inside the caller's transaction
 * (nested calls join it). A scene's
 * null fields stay NULL columns (02: "null = missing"); `missing[]` is derived here, never taken from the model.
 */
export function persistExtraction(project: OpenProject, out: ScriptExtractOutput, now: number): PersistedExtraction {
  const scenes = orderedScenes(out);
  const keys = orderKeysBetween(null, null, scenes.length);
  const sceneIds: string[] = [];
  const warnings: string[] = [];
  project.tx((tx) => {
    const versionId = approvedScriptVersionId(tx.sqlite);
    const texts = cutSceneTexts(readScriptText(project, tx.sqlite, versionId), scenes.map((s) => s.slugline));
    const stageEnv = { projectId: project.id, now, emit: (i: Parameters<typeof project.events.emit>[0]) => project.events.emit(i) };
    const insert = tx.sqlite.prepare('INSERT INTO scene (id, order_key, sequence_id, folder_name, slugline, summary, est_duration_sec, script_version_id, text) VALUES (?,?,?,?,?,?,?,?,?)');
    scenes.forEach((s, i) => {
      const id = ulid(now);
      const est = s.estDurationSec === null ? null : Math.round(s.estDurationSec);
      const folder = sceneFolderName(i + 1, s);
      insert.run(id, keys[i], IMPLICIT_SEQUENCE_ID, folder, s.slugline, s.summary, est, versionId, texts[i]);
      sceneIds.push(id);
      moveStage(tx.orm, stageEnv, { subjectType: 'scene', subjectId: id, stage: 'scene', status: 'draft', eventReason: 'engine' });
      project.events.emit([
        {
          type: 'scene.upserted',
          entityId: id,
          data: { order_key: keys[i]!, sequence_id: IMPLICIT_SEQUENCE_ID, folder_name: folder, slugline: s.slugline, summary: s.summary, location_subject_id: null, est_duration_sec: est },
        },
      ]);
    });
    recomputeScenesStage(tx.orm, stageEnv, 'engine', true);
    // V5-T04: a valid proposal puts the scenes in sequences; anything else leaves them in the implicit one.
    const runs = validRuns(out.sequences, scenes.map((q) => q.number));
    const written = new Map<string, { title: string; act_label: string | null; summary: string }>();
    if (out.sequences !== undefined && out.sequences.length > 0 && runs === null) warnings.push('The proposed sequences did not cover the scenes in order, so every scene stays in one sequence.');
    if (runs !== null && out.sequences !== undefined) {
      const projectId = (tx.sqlite.prepare('SELECT project_id AS p FROM sequence WHERE id = ?').get(IMPLICIT_SEQUENCE_ID) as { p: string }).p;
      const setScene = tx.sqlite.prepare('UPDATE scene SET sequence_id = ? WHERE id = ?');
      let at = 0;
      out.sequences.forEach((q, qi) => {
        const id = qi === 0 ? IMPLICIT_SEQUENCE_ID : ulid(now);
        const row = { title: q.title, act_label: q.actLabel, summary: q.summary ?? '' };
        if (qi === 0) tx.sqlite.prepare('UPDATE sequence SET title = ?, act_label = ?, summary = ? WHERE id = ?').run(row.title, row.act_label, row.summary, id);
        else tx.sqlite.prepare("INSERT INTO sequence (id, project_id, ord, title, act_label, summary, status) VALUES (?,?,?,?,?,?,'draft')").run(id, projectId, qi, row.title, row.act_label, row.summary);
        written.set(id, row);
        for (let k = 0; k < runs[qi]!.length; k++, at++) {
          setScene.run(id, sceneIds[at]);
          if (qi !== 0) project.events.emit([{ type: 'scene.upserted', entityId: sceneIds[at]!, data: { sequence_id: id } }]);
        }
      });
    }
    const seqEvents: { type: 'sequence.upserted'; entityId: string; data: object }[] = syncSequences(tx.sqlite).map((e) => (written.has(e.entityId) ? { ...e, data: { ...e.data, ...written.get(e.entityId)! } } : e));
    for (const [id, row] of written) if (!seqEvents.some((e) => e.entityId === id)) seqEvents.push({ type: 'sequence.upserted', entityId: id, data: row });
    if (seqEvents.length > 0) project.events.emit(seqEvents);
    persistSubjects(tx, { now, emit: (i) => project.events.emit(i) }, extractSubjects(out), scenes.map((scene, i) => ({ id: sceneIds[i]!, scene })));
    const briefRow = tx.sqlite.prepare('SELECT brief_json FROM project').get() as { brief_json: string | null } | undefined;
    const brief = briefRow?.brief_json == null ? undefined : FilmBriefSchema.safeParse(JSON.parse(briefRow.brief_json));
    writeFilmContext(project, buildFilmMarkdown(out, brief?.success === true ? brief.data : undefined), 'llm', now);
  });
  return { sceneIds, sceneMissing: scenes.map(sceneMissing), subjectMissing: out.subjects.map(subjectMissing), warnings };
}

export const step = defineStep<ScriptExtractInput, ScriptExtractOutput>({
  id: SCRIPT_EXTRACT_STEP_ID,
  scope: 'film',
  input: ScriptExtractInputSchema,
  output: ScriptExtractOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input, env) => {
    const treatment = input.treatment ?? treatmentSummary(env.projectRoot);
    return { user: treatment === undefined ? input.text : `${treatment}\n\n---\n\n${input.text}` };
  },
  effort: 'high',
  maxTurns: 3,
  timeoutMs: TIMEOUT_EXTRACT_MS,
  // Q-1-111: scene rows + film.md v1 commit with the node's `ready`.
  onSuccess: (_tx, output, env) => {
    for (const w of persistExtraction(env.project, output, env.now).warnings) console.warn(`[kine] script.extract: ${w}`);
  },
});

/**
 * Up to ~30 scenes: one backend call. Longer: chunks of at most 25 scenes through the runner's queue, merged in code
 * and persisted once with the node's `ready` (DL-27, Q-1-114).
 */
export function extractScript(runner: Pick<StepRunner, 'runStep' | 'runChunks'>, ctx: RunStepCtx, req: { nodeId: string; text: string; skillsTargetId?: string }): Promise<StepRunResult<ScriptExtractOutput>> {
  const chunks = splitScriptIntoChunks(req.text);
  const skillsTarget = req.skillsTargetId !== undefined ? { skillsTargetId: req.skillsTargetId } : {};
  if (chunks.length === 1) return runner.runStep<ScriptExtractOutput>(ctx, { stepId: SCRIPT_EXTRACT_STEP_ID, nodeId: req.nodeId, ...skillsTarget, input: { text: req.text } });
  return runner.runChunks<ScriptExtractInput, ScriptExtractOutput>(ctx, {
    stepId: SCRIPT_EXTRACT_STEP_ID,
    nodeId: req.nodeId,
    ...skillsTarget,
    inputs: chunks.map((text) => ({ text })),
    merge: mergeExtractResults,
  });
}
