import { existsSync } from 'node:fs';
import { hostname } from 'node:os';
import { eq } from 'drizzle-orm';
import { ProjectTrashPayloadSchema, ProjectTrashResultSchema } from '@kine/schema';
import { projects } from '../../app/schema';
import { kineError } from '../../errors';
import { decideLock, isPidAlive, readLock } from '../../project/lock';
import { defineCommand } from '../define';

/** `project.trash`: the folder goes to the OS trash through main (10 §11, Q-1-29), then the registry row goes. */
export const command = defineCommand({
  type: 'project.trash',
  payload: ProjectTrashPayloadSchema,
  result: ProjectTrashResultSchema,
  stream: 'app',
  async handle(ctx, payload) {
    const { engine } = ctx;
    const { orm } = engine.get('appDb');
    const row = orm.select().from(projects).where(eq(projects.id, payload.id)).get();
    if (row === undefined) throw kineError('invalid_request', `unknown film ${payload.id}`, { at: ctx.now });
    if (engine.get('projects').current(payload.id) !== undefined) {
      throw kineError('locked', 'Close the film before moving it to the trash', { at: ctx.now });
    }
    // 04 §7 / 10 §9: a live lock held by another process or host blocks the trash; a stale or missing one does not.
    const decision = decideLock(existsSync(row.absPath) ? readLock(row.absPath) : null, {
      appInstanceId: '', // never ours: this engine's own open projects were refused above
      hostname: hostname(),
      pid: process.pid,
      appVersion: '',
      now: () => ctx.now,
      isPidAlive,
    });
    if (decision.action === 'block') {
      throw kineError('locked', decision.reason === 'same_host' ? 'Open in another window' : `Open on ${decision.hostname}`, { at: ctx.now });
    }
    // A folder that is already gone (a "missing" project) has nothing to trash; the row is still removed.
    if (existsSync(row.absPath)) await engine.get('hostRpc').call('shell.trashItem', { absPath: row.absPath });
    orm.delete(projects).where(eq(projects.id, payload.id)).run();
    return { id: payload.id };
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: true, spend: 'none' } as const;
