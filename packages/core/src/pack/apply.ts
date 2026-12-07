// applyPack (V8-T10, DL-119, DL-105): merge each group of take-less shots into its first shot as one multi-cut shot; remove the others.
// Runs inside the caller's transaction; creates no job, attempt or take.
import type { ShotCut } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import { kineError } from '../errors';
import { readCuts, writeCuts } from '../domain/shot-cuts';
import type { ProjectOrm } from '../project/db';
import { moveStage, type StageEmit } from '../stages/repo';

export interface PackEnv { projectId: string; now: number; emit: StageEmit }
type Tx = { sqlite: Pick<SqliteDb, 'prepare'>; orm: ProjectOrm };

export function applyPack(tx: Tx, env: PackEnv, sceneId: string, groups: readonly (readonly string[])[]): { shotIds: string[]; removedShotIds: string[] } {
  const q = tx.sqlite;
  const shotIds: string[] = [];
  const removed: string[] = [];
  for (const group of groups) {
    if (group.length < 2) continue;
    const [keep, ...rest] = group as [string, ...string[]];
    const cuts: ShotCut[] = [];
    let offset = 0;
    for (const id of group) {
      const own = q.prepare('SELECT scene_id FROM shot WHERE id = ?').get(id) as { scene_id: string } | undefined;
      if (own === undefined || own.scene_id !== sceneId) throw kineError('invalid_request', `unknown shot ${id} in scene ${sceneId}`);
      for (const c of readCuts(q, id) ?? []) {
        cuts.push({ ...c, ord: cuts.length + 1, startSec: c.startSec + offset, endSec: c.endSec + offset });
      }
      offset = cuts[cuts.length - 1]!.endSec;
    }
    for (const id of rest) q.prepare('DELETE FROM shot_cut WHERE shot_id = ?').run(id);
    writeCuts(tx, keep, cuts);
    q.prepare('UPDATE shot SET duration_sec = ?, prompt_override = NULL WHERE id = ?').run(offset, keep);
    for (const id of rest) {
      q.prepare('UPDATE OR IGNORE shot_look SET shot_id = ? WHERE shot_id = ?').run(keep, id);
      q.prepare('DELETE FROM shot_look WHERE shot_id = ?').run(id);
      q.prepare('UPDATE dialogue_line SET shot_id = ? WHERE shot_id = ?').run(keep, id);
      const cardIds = q.prepare('SELECT id FROM card WHERE shot_id = ? AND deleted_at IS NULL').all(id) as { id: string }[];
      for (const c of cardIds) {
        q.prepare('UPDATE card SET deleted_at = ?, shot_id = NULL WHERE id = ?').run(env.now, c.id);
        env.emit([{ type: 'card.upserted', entityId: c.id, data: { shot_id: null } }]);
      }
      q.prepare("DELETE FROM stage_record WHERE subject_type = 'shot' AND subject_id = ?").run(id);
      q.prepare('DELETE FROM shot WHERE id = ?').run(id);
      removed.push(id);
    }
    const rec = q.prepare("SELECT status FROM stage_record WHERE subject_type = 'shot' AND subject_id = ? AND stage = 'shot'").get(keep) as { status: string } | undefined;
    if (rec !== undefined && ['draft', 'awaiting_confirmation', 'confirmed'].includes(rec.status)) {
      moveStage(tx.orm, env, { subjectType: 'shot', subjectId: keep, stage: 'shot', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
    }
    env.emit([{ type: 'shot.upserted', entityId: keep, data: { duration_sec: offset, prompt_override: null } }]);
    shotIds.push(keep);
  }
  if (removed.length > 0) {
    const plan = q.prepare("SELECT status FROM stage_record WHERE subject_type = 'scene' AND subject_id = ? AND stage = 'plan'").get(sceneId) as { status: string } | undefined;
    if (plan !== undefined && ['draft', 'awaiting_confirmation', 'confirmed'].includes(plan.status)) {
      moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'plan', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
    }
  }
  return { shotIds, removedShotIds: removed };
}
