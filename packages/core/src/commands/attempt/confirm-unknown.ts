// attempt.confirmUnknown (03 §3, 07 "Unknown submits", slice 1 = manual): the user resolves an `unknown` submit.
//   match     the user supplies a provider job id; one status GET verifies it, then the job is tracked (-> generating)
//   resubmit  same attempt goes back to `waiting` (old job row deleted), the normal enqueue submits it again - may be charged twice
//   abandon   -> failed
//   check     reconcile by 07's list rule (V13-T09): one unclaimed candidate -> tracked like match; none / ambiguous -> stays unknown
// Every path frees the slot the unknown attempt kept (07 §5, Q-1-107).
import { AttemptConfirmUnknownPayloadSchema, AttemptConfirmUnknownResultSchema, type KineError } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { transitionAttempt, type AttemptEvent, type AttemptState } from '../../domain/attempt';
import { defineCommand, type HandlerCtx } from '../define';
import { syncShotStageForTake } from '../../stages/shot-stage';
import { applyMatch, reconcileAttempt } from '../../tracker/reconcile';

interface Row {
  take_id: string;
  state: AttemptState;
  model_id: string | null;
  submit_started_at: number | null;
}

function step(from: AttemptState, event: AttemptEvent): AttemptState {
  const t = transitionAttempt(from, event);
  if (t === null) throw kineError('invalid_request', `attempt is ${from}; only an unknown submit can be confirmed`);
  return t.state;
}

export const command = defineCommand({
  type: 'attempt.confirmUnknown',
  payload: AttemptConfirmUnknownPayloadSchema,
  result: AttemptConfirmUnknownResultSchema,
  stream: 'project',
  async handle(ctx: HandlerCtx, payload) {
    const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
    const { engine } = ctx;
    const project = ctx.projectId === undefined ? undefined : engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw bad('No film is open');
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const load = (): Row => {
      const row = project.db.sqlite
        .prepare('SELECT a.take_id, a.state, t.model_id, j.submit_started_at FROM attempt a JOIN take t ON t.id = a.take_id LEFT JOIN job j ON j.attempt_id = a.id WHERE a.id = ?')
        .get(payload.attemptId) as Row | undefined;
      if (row === undefined) throw bad(`unknown attempt ${payload.attemptId}`);
      if (row.state !== 'unknown') throw bad(`attempt ${payload.attemptId} is ${row.state}; only an unknown submit can be confirmed`);
      return row;
    };
    const first = load();
    const tracker = engine.get('tracker');

    let jobId = payload.providerJobId;
    let checked: 'matched' | undefined;
    if (payload.action === 'check') {
      // V13-T09 / Q-V13-8: reconcile against the provider's list before anyone resubmits; nothing is submitted here.
      const adapter = first.model_id === null ? undefined : engine.get('byteplusAdapters').for(first.model_id);
      let out;
      try {
        out = await reconcileAttempt(project, adapter, payload.attemptId);
      } catch (e) {
        const msg = e instanceof KineErrorException ? e.kine.message : 'the list call failed';
        throw bad(`The provider could not be checked: ${msg}`);
      }
      if (out.result !== 'matched') {
        return { attemptId: payload.attemptId, state: 'unknown' as const, result: out.result, ...(out.result === 'ambiguous' ? { candidates: out.candidates.map((c) => ({ providerJobId: c.providerJobId, ...(c.createdAt !== undefined ? { createdAt: c.createdAt } : {}) })) } : {}) };
      }
      jobId = out.providerJobId;
      checked = 'matched';
    }

    if (payload.action === 'match' || checked) {
      if (jobId === undefined) throw bad('Match needs the provider job id');
      const claimed = project.db.sqlite.prepare('SELECT 1 AS x FROM job WHERE provider_job_id = ? AND attempt_id <> ?').get(jobId, payload.attemptId);
      if (claimed !== undefined) throw bad('That provider job already belongs to another card');
      if (!checked) {
        const adapter = first.model_id === null ? undefined : engine.get('byteplusAdapters').for(first.model_id);
        if (adapter === undefined) throw kineError('model_unavailable', `No adapter is available for ${first.model_id ?? 'this take'}`, { at: ctx.now });
        // One status GET proves the provider has this task (07 "Unknown submits": Match).
        let found: boolean;
        try {
          found = (await adapter.getStatus([jobId])).has(jobId);
        } catch (e) {
          const msg = e instanceof KineErrorException ? e.kine.message : 'the status call failed';
          throw bad(`The provider could not confirm that job: ${msg}`);
        }
        if (!found) throw bad('The provider returned no task for that id');
      }
      load();
      applyMatch(project, { attemptId: payload.attemptId, providerJobId: jobId, now: ctx.now, emit: emitCtx });
      // Holds (or keeps) its slot and puts the job on the wheel, due now. If the tracker cannot start it, keep at least the slot
      // and tell the user: the job is polled again the next time the project opens.
      if (!tracker.track(project.id, payload.attemptId)) {
        if (!tracker.hold(project.id, payload.attemptId)) throw bad('The job was matched but could not be tracked; reopen the film to resume it');
      }
      return { attemptId: payload.attemptId, state: 'generating' as const, ...(checked ? { result: 'matched' as const } : {}) };
    }

    if (payload.action === 'resubmit') {
      project.tx((tx) => {
        const row = load();
        const state = step(row.state, { type: 'confirm_resubmit' });
        tx.sqlite.prepare('DELETE FROM job WHERE attempt_id = ?').run(payload.attemptId);
        tx.sqlite.prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = NULL, next_retry_at = NULL, submitted_at = NULL, finished_at = NULL WHERE id = ?').run(state, payload.attemptId);
        tx.sqlite.prepare('UPDATE take SET status = ?, finished_at = NULL WHERE id = ?').run(state, row.take_id);
        project.events.emit(
          [
            { type: 'attempt.updated', entityId: payload.attemptId, data: { state, pause_reason: null, error: null, next_retry_at: null, submitted_at: null, finished_at: null } },
            { type: 'take.upserted', entityId: row.take_id, data: { status: state, finished_at: null } },
          ],
          emitCtx,
        );
        syncShotStageForTake(tx, { projectId: project.id, now: ctx.now, emit: (i) => project.events.emit(i, emitCtx) }, row.take_id, 'start');
      });
      // The committed `waiting` event only schedules a pump (microtask): the old slot is freed first, then re-acquired.
      tracker.release(payload.attemptId);
      return { attemptId: payload.attemptId, state: 'waiting' as const };
    }

    project.tx((tx) => {
      const row = load();
      const state = step(row.state, { type: 'fail' });
      const error: KineError = kineError('submit_unconfirmed', 'You abandoned this check; the provider may still have started this video', { retryable: false, scope: 'card', at: ctx.now }).kine;
      tx.sqlite.prepare('UPDATE job SET terminal = 1 WHERE attempt_id = ?').run(payload.attemptId);
      tx.sqlite.prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = ?, finished_at = ? WHERE id = ?').run(state, JSON.stringify(error), ctx.now, payload.attemptId);
      tx.sqlite.prepare('UPDATE take SET status = ?, finished_at = ? WHERE id = ?').run(state, ctx.now, row.take_id);
      project.events.emit(
        [
          { type: 'attempt.updated', entityId: payload.attemptId, data: { state, pause_reason: null, error, finished_at: ctx.now } },
          { type: 'take.upserted', entityId: row.take_id, data: { status: state, finished_at: ctx.now } },
        ],
        emitCtx,
      );
      syncShotStageForTake(tx, { projectId: project.id, now: ctx.now, emit: (i) => project.events.emit(i, emitCtx) }, row.take_id, 'finish');
    });
    tracker.release(payload.attemptId);
    return { attemptId: payload.attemptId, state: 'failed' as const };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: false, spend: 'none' } as const;
