// scene.resume / project.resume (V13-T13, 04 "Recovery on project open"): restarts `paused` attempts and `waiting` attempts held by a pause
// reason, in script order (scene, shot, take). A provider that is still paused keeps its attempts as they are. Ready, failed and
// every other state are never touched, so approved and downloaded takes stay as they are. Nothing new is created and nothing is quoted.
import { SceneResumePayloadSchema, SceneResumeResultSchema } from '@kine/schema';
import { createProviderPauses } from '../../providers/pause';
import { transitionAttempt } from '../../domain/attempt';
import type { EngineContext } from '../../modules';
import type { OpenProject } from '../../project/service';
import { syncShotStageEngine } from '../../stages/shot-stage';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

/** True while the provider's saved key is invalid or out of quota (PV4). Engines without a vault have no pauses. */
export function providerPausedFn(engine: EngineContext): (provider: string) => boolean {
  if (!engine.has('credentials') || !engine.has('appEvents')) return () => false;
  const pauses = createProviderPauses({
    credentials: engine.get('credentials'),
    events: engine.get('appEvents'),
    run: (fn) => engine.get('appDb').sqlite.transaction(fn)(),
  });
  return pauses.isPaused;
}

interface Row {
  id: string;
  take_id: string;
  state: string;
  pause_reason: string | null;
  provider: string | null;
}

/** Releases the attempts of one scene, or of the whole film; returns how many went back to the scheduler. */
export function resumeAttempts(project: Pick<OpenProject, 'id' | 'events' | 'tx'>, now: number, isPaused: (provider: string) => boolean, sceneId?: string): number {
  return project.tx((tx) => {
    const rows = tx.sqlite
      .prepare(
        `SELECT a.id, a.take_id, a.state, a.pause_reason, t.provider
         FROM attempt a JOIN take t ON t.id = a.take_id JOIN card c ON c.id = t.card_id JOIN shot sh ON sh.id = c.shot_id JOIN scene s ON s.id = sh.scene_id
         WHERE (a.state = 'paused' OR (a.state = 'waiting' AND a.pause_reason IS NOT NULL)) AND (? IS NULL OR s.id = ?)
         ORDER BY s.order_key, s.id, sh.order_key, sh.id, t.created_at, a.created_at, a.id`,
      )
      .all(sceneId ?? null, sceneId ?? null) as Row[];
    let n = 0;
    for (const r of rows) {
      if (r.provider !== null && isPaused(r.provider)) continue;
      if (r.state === 'paused') {
        const next = transitionAttempt('paused', { type: 'resume' });
        if (next === null) continue;
      }
      tx.sqlite.prepare("UPDATE attempt SET state = 'waiting', pause_reason = NULL WHERE id = ?").run(r.id);
      tx.sqlite.prepare("UPDATE take SET status = 'waiting' WHERE id = ?").run(r.take_id);
      // The `waiting` event is what enqueues the attempt (tracker attach listener); the events go out in script order.
      project.events.emit([
        { type: 'attempt.updated', entityId: r.id, data: { state: 'waiting', pause_reason: null } },
        { type: 'take.upserted', entityId: r.take_id, data: { status: 'waiting' } },
      ]);
      syncShotStageEngine(tx, project, now, r.take_id, 'start');
      n++;
    }
    return n;
  });
}

export const command = defineCommand({
  type: 'scene.resume',
  payload: SceneResumePayloadSchema,
  result: SceneResumeResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    return { resumed: resumeAttempts(open, ctx.now, providerPausedFn(ctx.engine), sceneId) };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
