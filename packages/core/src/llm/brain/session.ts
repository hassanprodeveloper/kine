// The film's one warm session (spec 18 §4.4, §4.5): the per-film lock, the rebuild triggers, and the `brain_session`
// row. Vendor-neutral: it knows ids and numbers, never a CLI flag. Journal turns carry the session row id (FB-R2).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Database } from 'better-sqlite3';
import { ulid } from 'ulid';
import type { Clock } from '../../host/ports';
import type { OpenProject } from '../../project/service';
import { BRAIN_TOKEN_CAP } from './warm-gate';
import { appendTurn, type TurnTokens } from './journal';
import type { Pack, PackPartId } from './pack';
import { journalSummary, type SummaryTurn } from './summary';
import { otherBackendSince } from './transcript';

/** Fixed English strings shown in the Brain row (spec 18 §4.4). */
export type RebuildReason = string;

/** Used when the backend reported no cache lifetime: the shorter documented TTL (A-FB2-T04a-3, `RF/` A2). */
export const DEFAULT_CACHE_LIFETIME_MS = 300_000;

export const PART_NAMES: Record<PackPartId, string> = {
  rules: 'standing rules',
  guide: 'guide',
  preferences: 'preferences',
  benchmark: 'benchmark',
  filmMd: 'film.md',
  style: 'style',
  profile: 'director profile',
};

export interface PrepareInput {
  backend: { id: string };
  model: string | null;
  effort: string | null;
  pack: Pack;
  workingDir: string;
  /** Test hook: the token cap (default `BRAIN_TOKEN_CAP`). */
  tokenCap?: number | null;
}

export interface PreparedTurn {
  /** The brain_session row id (journal turns point here). */
  id: string;
  /** The CLI-side session id (`llm_run.session_id`). */
  native: string;
  resume: boolean;
  reason?: RebuildReason;
  /** The journal summary a new session starts from ('' on a resume or an empty journal). */
  summary: string;
}

interface SessionRow {
  id: string;
  backend: string;
  native_id: string;
  model: string | null;
  backend_version: string | null;
  est_tokens: number;
  turns: number;
  state: 'warm' | 'stale' | 'reset';
  last_turn_at: number | null;
}

type Tx = { sqlite: Database };

export interface FilmSessions {
  /** FIFO per film (spec 18 §4.5). An aborted waiter leaves the queue and rejects with an AbortError. */
  lock(projectId: string, signal?: AbortSignal): Promise<() => void>;
  prepareTurn(project: OpenProject, input: PrepareInput): PreparedTurn;
  recordTurn(tx: Tx, project: OpenProject, sessionId: string, turn: { tokens?: TurnTokens | undefined; backendVersion: string }): void;
  markStale(tx: Tx, project: OpenProject, sessionId: string, reason: RebuildReason): void;
}

export function createFilmSessions(deps: { clock: Clock; newSessionId: () => string }): FilmSessions {
  const tails = new Map<string, { waiters: { grant(): void }[]; held: boolean }>();

  function lock(projectId: string, signal?: AbortSignal): Promise<() => void> {
    let q = tails.get(projectId);
    if (q === undefined) tails.set(projectId, (q = { waiters: [], held: false }));
    const queue = q;
    return new Promise((resolve, reject) => {
      const entry = {
        grant: () => {
          signal?.removeEventListener('abort', onAbort);
          queue.held = true;
          resolve(() => {
            queue.held = false;
            next();
          });
        },
      };
      const next = (): void => {
        const w = queue.waiters.shift();
        if (w !== undefined) w.grant();
        else if (tails.get(projectId) === queue) tails.delete(projectId);
      };
      const onAbort = (): void => {
        const i = queue.waiters.indexOf(entry);
        if (i >= 0) queue.waiters.splice(i, 1);
        reject(new DOMException('aborted', 'AbortError'));
      };
      if (signal?.aborted === true) return onAbort();
      if (queue.held) {
        signal?.addEventListener('abort', onAbort, { once: true });
        queue.waiters.push(entry);
      } else entry.grant();
    });
  }

  const readContent = (project: OpenProject, rel: string): Record<string, unknown> | undefined => {
    try {
      const v: unknown = JSON.parse(readFileSync(join(project.root, rel), 'utf8'));
      return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };

  const lastTurn = (project: OpenProject, sessionId: string, where: string): Record<string, unknown> | undefined => {
    const r = project.db.sqlite
      .prepare(`SELECT content_rel_path AS rel FROM brain_turn WHERE session_id = ? AND ${where} ORDER BY created_at DESC, rowid DESC LIMIT 1`)
      .get(sessionId) as { rel: string } | undefined;
    return r === undefined ? undefined : readContent(project, r.rel);
  };

  const emitState = (project: OpenProject, state: 'warm' | 'stale' | 'reset', estTokens: number, turns: number, reason?: string): void => {
    project.events.emit([
      { type: 'brain.updated', entityId: project.id, data: { projectId: project.id, state, ...(reason !== undefined ? { rebuildReason: reason } : {}), estTokens, turns } },
    ]);
  };

  /** The first reason that applies, or undefined to resume (spec 18 §4.4). */
  function reasonFor(project: OpenProject, row: SessionRow, input: PrepareInput): RebuildReason | undefined {
    if (row.state === 'stale') {
      const r = lastTurn(project, row.id, "step = 'brain.stale'");
      return typeof r?.reason === 'string' ? r.reason : 'context reset';
    }
    if (row.backend !== input.backend.id || otherBackendSince(project, row.id, row.backend)) return 'provider changed';
    if (row.model !== input.model) return 'model changed';
    const stored = lastTurn(project, row.id, "step = 'brain.rebuild'");
    const was = new Map(((stored?.packParts ?? []) as { id: PackPartId; hash: string }[]).map((p) => [p.id, p.hash]));
    const now = new Map(input.pack.parts.map((p) => [p.id, p.hash]));
    for (const id of Object.keys(PART_NAMES) as PackPartId[]) if (was.get(id) !== now.get(id)) return `${PART_NAMES[id]} changed`;
    if (stored?.workingDir !== input.workingDir) return 'film folder moved';
    const cap = input.tokenCap === undefined ? BRAIN_TOKEN_CAP : input.tokenCap;
    if (cap !== null && row.est_tokens > cap) return 'token limit reached';
    if (row.last_turn_at !== null) {
      const life = lastTurn(project, row.id, "role = 'assistant'")?.cacheLifetimeMs;
      const lifetime = typeof life === 'number' ? life : DEFAULT_CACHE_LIFETIME_MS;
      if (deps.clock.now() - row.last_turn_at > lifetime && row.est_tokens > firstTurnTokens(project, row.id)) return 'idle past cache lifetime';
    }
    return undefined;
  }

  function firstTurnTokens(project: OpenProject, sessionId: string): number {
    const t = project.db.sqlite
      .prepare("SELECT input_tokens AS i, output_tokens AS o, cache_read_tokens AS r, cache_write_tokens AS w FROM brain_turn WHERE session_id = ? AND role = 'assistant' ORDER BY created_at, rowid LIMIT 1")
      .get(sessionId) as { i: number | null; o: number | null; r: number | null; w: number | null } | undefined;
    return t === undefined ? 0 : (t.i ?? 0) + (t.o ?? 0) + (t.r ?? 0) + (t.w ?? 0);
  }

  function summaryOf(project: OpenProject): string {
    const rows = project.db.sqlite
      .prepare("SELECT step, created_at AS createdAt, content_rel_path AS rel FROM brain_turn WHERE role = 'assistant' AND step NOT LIKE 'brain.%' ORDER BY created_at DESC, rowid DESC")
      .all() as { step: string; createdAt: number; rel: string }[];
    const seen = new Set<string>();
    const turns: SummaryTurn[] = [];
    for (const r of rows) {
      if (seen.has(r.step)) continue;
      const c = readContent(project, r.rel);
      if (c === undefined || !('output' in c)) continue; // a failed turn is not a decision
      seen.add(r.step);
      turns.push({ step: r.step, createdAt: r.createdAt, output: c.output });
    }
    return journalSummary(turns);
  }

  function prepareTurn(project: OpenProject, input: PrepareInput): PreparedTurn {
    // The most recent session of the film: a `reset` one (Reset context) means the next step rebuilds as "context reset".
    const latest = project.db.sqlite.prepare('SELECT * FROM brain_session ORDER BY created_at DESC, rowid DESC LIMIT 1').get() as SessionRow | undefined;
    const reset = latest?.state === 'reset';
    const live = reset ? undefined : latest;
    const reason = reset ? 'context reset' : live === undefined ? undefined : reasonFor(project, live, input);
    if (live !== undefined && reason === undefined) return { id: live.id, native: live.native_id, resume: true, summary: '' };
    const now = deps.clock.now();
    const id = ulid();
    const native = deps.newSessionId();
    const why = latest === undefined ? 'first step' : reason!;
    const summary = summaryOf(project);
    project.tx((tx) => {
      if (live !== undefined) tx.sqlite.prepare("UPDATE brain_session SET state = 'reset' WHERE id = ?").run(live.id);
      tx.sqlite
        .prepare('INSERT INTO brain_session (id, backend, native_id, model, effort, pack_hash, est_tokens, turns, state, created_at) VALUES (?,?,?,?,?,?,0,0,?,?)')
        .run(id, input.backend.id, native, input.model, input.effort, input.pack.hash, 'warm', now);
      appendTurn(tx, project, {
        sessionId: id,
        runId: null,
        step: 'brain.rebuild',
        role: 'user',
        content: { reason: why, summary, packParts: input.pack.parts, workingDir: input.workingDir },
        now,
      });
      emitState(project, 'warm', 0, 0, latest === undefined ? undefined : why);
    });
    return { id, native, resume: false, reason: why, summary };
  }

  function recordTurn(tx: Tx, project: OpenProject, sessionId: string, turn: { tokens?: TurnTokens | undefined; backendVersion: string }): void {
    const row = tx.sqlite.prepare('SELECT * FROM brain_session WHERE id = ?').get(sessionId) as SessionRow | undefined;
    if (row === undefined) return;
    const est = turn.tokens === undefined ? row.est_tokens : turn.tokens.input + turn.tokens.cacheRead + turn.tokens.cacheWrite + turn.tokens.output;
    const turns = row.turns + 1;
    tx.sqlite
      .prepare('UPDATE brain_session SET turns = ?, est_tokens = ?, last_turn_at = ?, backend_version = COALESCE(backend_version, ?) WHERE id = ?')
      .run(turns, est, deps.clock.now(), turn.backendVersion, sessionId);
    if (row.backend_version !== null && row.backend_version !== turn.backendVersion) markStale(tx, project, sessionId, 'CLI updated');
    else emitState(project, row.state, est, turns);
  }

  function markStale(tx: Tx, project: OpenProject, sessionId: string, reason: RebuildReason): void {
    const row = tx.sqlite.prepare('SELECT * FROM brain_session WHERE id = ?').get(sessionId) as SessionRow | undefined;
    if (row === undefined || row.state !== 'warm') return;
    tx.sqlite.prepare("UPDATE brain_session SET state = 'stale' WHERE id = ?").run(sessionId);
    appendTurn(tx, project, { sessionId, runId: null, step: 'brain.stale', role: 'user', content: { reason }, now: deps.clock.now() });
    const fresh = tx.sqlite.prepare('SELECT est_tokens, turns FROM brain_session WHERE id = ?').get(sessionId) as { est_tokens: number; turns: number };
    emitState(project, 'stale', fresh.est_tokens, fresh.turns, reason);
  }

  return { lock, prepareTurn, recordTurn, markStale };
}

/**
 * Marks the film's live session `reset` and journals a `brain.reset` turn (spec 18 §4.4, DL-135). Returns whether a live
 * session existed; the caller emits `brain.updated` (it shares the transaction).
 */
export function resetSession(tx: Tx, project: OpenProject, now: number): boolean {
  const live = tx.sqlite.prepare("SELECT id FROM brain_session WHERE state IN ('warm','stale') ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as { id: string } | undefined;
  if (live === undefined) return false;
  tx.sqlite.prepare("UPDATE brain_session SET state = 'reset' WHERE id = ?").run(live.id);
  appendTurn(tx, project, { sessionId: live.id, runId: null, step: 'brain.reset', role: 'user', content: {}, now });
  return true;
}
