// scene.detail (03 §4, W17): everything the scene panel shows, from project.db only. Media is addressed by asset id;
// no URL, path or key. Registered by convention: queries are discovered only as top-level `queries/*.ts`.
import { SceneDetailPayloadSchema, SceneDetailResultSchema, type SceneDetailResult, type SceneSubjectUse } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import { kineError } from '../errors';
import { defineQuery } from './define';
import { sceneFilmLook } from './scene-detail/film-look';
import { lookUsed } from './scene-detail/look-used';
import { sceneStatus } from './scene-detail/status';

interface SceneRow {
  id: string;
  folder_name: string;
  slugline: string | null;
  summary: string | null;
  est_duration_sec: number | null;
  text: string | null;
  location_subject_id: string | null;
  style_override_json: string | null;
  approved_at: number | null;
  shots_node_id: string | null;
  script_version_id: string | null;
}
interface UseRow {
  subject_id: string;
  name: string;
  kind: string;
  look_id: string | null;
}

/** The number in `S005_night` is fixed at creation; a folder without one falls back to the scene's 1-based position. */
function sceneNumber(db: SqliteDb, scene: SceneRow): number {
  const m = /^S(\d+)_/.exec(scene.folder_name);
  if (m !== null) return Number(m[1]);
  const order = db.prepare('SELECT id FROM scene ORDER BY order_key, id').all() as { id: string }[];
  return order.findIndex((r) => r.id === scene.id) + 1;
}

export const query = defineQuery({
  type: 'scene.detail',
  payload: SceneDetailPayloadSchema,
  result: SceneDetailResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }): SceneDetailResult {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    const db = open.db.sqlite;
    const scene = db.prepare('SELECT * FROM scene WHERE id = ?').get(sceneId) as SceneRow | undefined;
    if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });

    // Subjects the scene uses, in subject order (ULID = creation order); the frozen look rides on the scene_subject row.
    const uses = db
      .prepare(
        `SELECT ss.subject_id, s.name, s.kind, ss.look_id FROM scene_subject ss JOIN subject s ON s.id = ss.subject_id
         WHERE ss.scene_id = ? AND s.deleted_at IS NULL ORDER BY s.id`,
      )
      .all(sceneId) as UseRow[];
    const frozen = new Map(uses.map((u) => [u.subject_id, u.look_id]));
    const use = (subjectId: string, name: string): SceneSubjectUse => ({ subjectId, name, lookUsed: lookUsed(db, subjectId, frozen.get(subjectId) ?? null) });
    const ofKind = (kind: string): SceneSubjectUse[] => uses.filter((u) => u.kind === kind).map((u) => use(u.subject_id, u.name));

    const loc =
      scene.location_subject_id === null
        ? undefined
        : (db.prepare('SELECT id, name FROM subject WHERE id = ? AND deleted_at IS NULL').get(scene.location_subject_id) as { id: string; name: string } | undefined);
    const characters = ofKind('character');
    const project = db.prepare('SELECT style_json FROM project LIMIT 1').get() as { style_json: string } | undefined;

    return {
      id: scene.id,
      number: sceneNumber(db, scene),
      name: scene.slugline,
      status: sceneStatus(db, scene.id, scene.approved_at),
      scriptVersionId: scene.script_version_id,
      slugline: scene.slugline,
      estDurationSec: scene.est_duration_sec,
      characterCount: characters.length,
      location: loc === undefined ? null : use(loc.id, loc.name),
      summary: scene.summary,
      text: scene.text,
      characters,
      props: ofKind('prop'),
      filmLook: sceneFilmLook(project?.style_json ?? null, scene.style_override_json),
      approved: scene.approved_at !== null,
      shotsNodeId: scene.shots_node_id,
    };
  },
});
