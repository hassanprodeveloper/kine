// scene.editWithClaude (W18/R2, S4-T05): one Claude exchange edits an unapproved scene (text, characters, looks,
// location). The run is logged by the runner (`llm_run` + `context/runs/<id>/`); the exchange and the values it
// replaced are kept in `kv` under `scene_edit:<sceneId>:<editId>` so `scene.undoEdit` can restore them exactly.
// Refused `locked` once the scene is approved. It starts no generation, job or attempt.
import { ulid } from 'ulid';
import { SceneEditWithClaudePayloadSchema, SceneEditWithClaudeResultSchema, type SceneEditInput, type SceneEditOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import type { SqliteDb } from '../../db/sqlite';
import { invalidateForScene } from '../../stages/invalidate';
import { SCENE_EDIT_STEP_ID } from '../../llm/steps/scene-edit';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export interface SceneEditSnapshot {
  slugline: string | null;
  summary: string | null;
  locationSubjectId: string | null;
  subjects: { subjectId: string; lookId: string | null }[];
}
export interface SceneEditRecord {
  request: string;
  reply: string;
  before: SceneEditSnapshot;
  after: SceneEditSnapshot;
  changed: string[];
  at: number;
  undoneAt: number | null;
}
export const sceneEditKey = (sceneId: string, editId: string): string => `scene_edit:${sceneId}:${editId}`;

export function readSnapshot(sqlite: SqliteDb, sceneId: string): SceneEditSnapshot {
  const s = sqlite.prepare('SELECT slugline, summary, location_subject_id AS loc FROM scene WHERE id = ?').get(sceneId) as { slugline: string | null; summary: string | null; loc: string | null };
  const subjects = sqlite.prepare('SELECT subject_id AS subjectId, look_id AS lookId FROM scene_subject WHERE scene_id = ? ORDER BY subject_id').all(sceneId) as SceneEditSnapshot['subjects'];
  return { slugline: s.slugline, summary: s.summary, locationSubjectId: s.loc, subjects };
}

/** Writes a snapshot back: scene text and location, and the exact scene_subject rows. */
export function writeSnapshot(sqlite: SqliteDb, sceneId: string, snap: SceneEditSnapshot): void {
  sqlite.prepare('UPDATE scene SET slugline = ?, summary = ?, location_subject_id = ? WHERE id = ?').run(snap.slugline, snap.summary, snap.locationSubjectId, sceneId);
  sqlite.prepare('DELETE FROM scene_subject WHERE scene_id = ?').run(sceneId);
  const ins = sqlite.prepare('INSERT INTO scene_subject (scene_id, subject_id, look_id) VALUES (?,?,?)');
  for (const s of snap.subjects) ins.run(sceneId, s.subjectId, s.lookId);
}

/** Fields that make a scene's shots stale (as `scene.update` does for slugline and summary; location and characters shape the shots too). */
export const SHOT_AFFECTING = new Set(['slugline', 'summary', 'location', 'characters', 'looks']);

/** Names of the fields that differ between two snapshots. */
export function changedFields(a: SceneEditSnapshot, b: SceneEditSnapshot): string[] {
  const out: string[] = [];
  if (a.slugline !== b.slugline) out.push('slugline');
  if (a.summary !== b.summary) out.push('summary');
  if (a.locationSubjectId !== b.locationSubjectId) out.push('location');
  const ids = (s: SceneEditSnapshot): string => s.subjects.map((x) => x.subjectId).join(',');
  if (ids(a) !== ids(b)) out.push('characters');
  const lookOf = new Map(a.subjects.map((x) => [x.subjectId, x.lookId]));
  if (b.subjects.some((x) => lookOf.has(x.subjectId) && lookOf.get(x.subjectId) !== x.lookId)) out.push('looks');
  return out;
}

const blankToNull = (s: string | null): string | null => (s === null || s.trim() === '' ? null : s);

export function assertEditable(sqlite: SqliteDb, sceneId: string, at: number): void {
  const row = sqlite.prepare('SELECT approved_at AS a FROM scene WHERE id = ?').get(sceneId) as { a: number | null } | undefined;
  if (row === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at });
  if (row.a !== null) throw kineError('locked', 'the scene is approved and cannot be edited', { at });
}

function buildInput(sqlite: SqliteDb, sceneId: string, nodeId: string, request: string): SceneEditInput {
  const snap = readSnapshot(sqlite, sceneId);
  const subjects = (sqlite.prepare('SELECT id, name, kind FROM subject WHERE deleted_at IS NULL ORDER BY id').all() as { id: string; name: string; kind: 'character' | 'prop' | 'location' }[]).map((s) => ({
    subjectId: s.id,
    name: s.name,
    kind: s.kind,
    looks: (sqlite.prepare('SELECT id, name FROM look WHERE subject_id = ? ORDER BY id').all(s.id) as { id: string; name: string }[]).map((l) => ({ lookId: l.id, name: l.name })),
  }));
  const nameOf = new Map(subjects.map((s) => [s.subjectId, s]));
  const loc = snap.locationSubjectId === null ? null : nameOf.get(snap.locationSubjectId);
  return {
    nodeId,
    sceneId,
    request,
    scene: {
      slugline: snap.slugline,
      summary: snap.summary,
      location: loc === null || loc === undefined ? null : { subjectId: loc.subjectId, name: loc.name },
      characters: snap.subjects.filter((x) => nameOf.get(x.subjectId)?.kind === 'character').map((x) => ({ subjectId: x.subjectId, name: nameOf.get(x.subjectId)!.name, lookId: x.lookId })),
    },
    subjects,
  };
}

/** The snapshot after applying a validated output: other kinds of scene_subject rows (props, the location) stay. */
function applyOutput(before: SceneEditSnapshot, out: SceneEditOutput, kindOf: (id: string) => string | undefined): SceneEditSnapshot {
  const after: SceneEditSnapshot = { ...before, subjects: before.subjects.map((s) => ({ ...s })) };
  if (out.slugline !== undefined) after.slugline = blankToNull(out.slugline);
  if (out.summary !== undefined) after.summary = blankToNull(out.summary);
  if (out.locationSubjectId !== undefined) after.locationSubjectId = out.locationSubjectId;
  if (out.characters !== undefined) {
    const kept = after.subjects.filter((s) => kindOf(s.subjectId) !== 'character');
    after.subjects = [...kept, ...out.characters.map((c) => ({ subjectId: c.subjectId, lookId: c.lookId }))].sort((a, b) => (a.subjectId < b.subjectId ? -1 : 1));
  }
  return after;
}

export const command = defineCommand({
  type: 'scene.editWithClaude',
  payload: SceneEditWithClaudePayloadSchema,
  result: SceneEditWithClaudeResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId, request }) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    assertEditable(sqlite, sceneId, ctx.now);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = sqlite.prepare("SELECT id FROM node WHERE type = 'scenes' ORDER BY created_at, id LIMIT 1").get() as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', 'the film has no scenes node', { at: ctx.now });
    const input = buildInput(sqlite, sceneId, node.id, request);
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SCENE_EDIT_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const out = result.output as SceneEditOutput;
    const editId = ulid();
    return open.tx((tx) => {
      // The scene may have been approved while Claude worked: nothing is applied then.
      assertEditable(tx.sqlite, sceneId, ctx.now);
      const before = readSnapshot(tx.sqlite, sceneId);
      const kinds = new Map((tx.sqlite.prepare('SELECT id, kind FROM subject').all() as { id: string; kind: string }[]).map((s) => [s.id, s.kind]));
      const after = applyOutput(before, out, (id) => kinds.get(id));
      const changed = changedFields(before, after);
      writeSnapshot(tx.sqlite, sceneId, after);
      const record: SceneEditRecord = { request, reply: out.reply, before, after, changed, at: ctx.now, undoneAt: null };
      tx.sqlite.prepare('INSERT INTO kv (key, value_json) VALUES (?, ?)').run(sceneEditKey(sceneId, editId), JSON.stringify({ ...record, runId: result.runId ?? null }));
      if (changed.length > 0) {
        if (changed.some((f) => SHOT_AFFECTING.has(f)) && ctx.projectId !== undefined) {
          invalidateForScene(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) }, sceneId);
        }
        open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: { slugline: after.slugline, summary: after.summary, location_subject_id: after.locationSubjectId } }], {
          ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
          clientId: ctx.client.id,
        });
      }
      return { editId, reply: out.reply, changed };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
