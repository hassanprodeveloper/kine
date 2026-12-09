// brain.state (DL-134, spec 18 §4.4, §4.6): the film's brain, its live session (else the latest reset one, else none),
// the token totals over the film's runs and the newest run's cache hit ratio.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as z from 'zod';
import { BrainStatePayloadSchema, BrainStateResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { readBrain } from '../llm/brain/film-brain';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'brain.state',
  payload: BrainStatePayloadSchema,
  result: BrainStateResultSchema,
  stream: 'project',
  handle(ctx): z.output<typeof BrainStateResultSchema> {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const db = open.db.sqlite;
    type Row = { id: string; state: 'warm' | 'stale' | 'reset'; est_tokens: number; turns: number; last_turn_at: number | null };
    const live = db.prepare("SELECT id, state, est_tokens, turns, last_turn_at FROM brain_session WHERE state IN ('warm','stale') ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as Row | undefined;
    const reset = live === undefined ? (db.prepare("SELECT id, state, est_tokens, turns, last_turn_at FROM brain_session WHERE state = 'reset' ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as Row | undefined) : undefined;
    const turnReason = (sessionId: string, step: string): string | undefined => {
      const t = db.prepare('SELECT content_rel_path AS rel FROM brain_turn WHERE session_id = ? AND step = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(sessionId, step) as { rel: string } | undefined;
      if (t === undefined) return undefined;
      try {
        const v = (JSON.parse(readFileSync(join(open.root, t.rel), 'utf8')) as { reason?: unknown }).reason;
        return typeof v === 'string' ? v : undefined;
      } catch {
        return undefined;
      }
    };
    let rebuildReason: string | undefined;
    if (live !== undefined) {
      const r = live.state === 'stale' ? turnReason(live.id, 'brain.stale') : turnReason(live.id, 'brain.rebuild');
      if (r !== undefined && r !== 'first step') rebuildReason = r;
    }
    const session: z.output<typeof BrainStateResultSchema>['session'] =
      live !== undefined
        ? { state: live.state, estTokens: live.est_tokens, turns: live.turns, lastTurnAt: live.last_turn_at, ...(rebuildReason !== undefined ? { rebuildReason } : {}) }
        : reset !== undefined
          ? { state: 'reset', estTokens: 0, turns: 0, lastTurnAt: reset.last_turn_at }
          : { state: 'none', estTokens: 0, turns: 0, lastTurnAt: null };
    const sums = db
      .prepare('SELECT COALESCE(SUM(input_tokens),0) AS input, COALESCE(SUM(output_tokens),0) AS output, COALESCE(SUM(cache_read_tokens),0) AS cacheRead, COALESCE(SUM(cache_write_tokens),0) AS cacheWrite FROM llm_run')
      .get() as { input: number; output: number; cacheRead: number; cacheWrite: number };
    const last = db
      .prepare('SELECT COALESCE(input_tokens,0) AS i, COALESCE(cache_read_tokens,0) AS r, COALESCE(cache_write_tokens,0) AS w FROM llm_run WHERE input_tokens IS NOT NULL OR output_tokens IS NOT NULL OR cache_read_tokens IS NOT NULL OR cache_write_tokens IS NOT NULL ORDER BY started_at DESC, rowid DESC LIMIT 1')
      .get() as { i: number; r: number; w: number } | undefined;
    const denominator = last === undefined ? 0 : last.r + last.w + last.i;
    return {
      brain: readBrain(db),
      session,
      totals: sums,
      lastHitRatio: last === undefined || denominator === 0 ? null : last.r / denominator,
    };
  },
});
