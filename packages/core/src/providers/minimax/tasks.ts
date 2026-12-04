// MiniMax V2 task calls (05 §1 endpoints, 07 §3; wire facts docs/research/v18-minimax-wire.md, 2026-12-05).
// Status strings quoted in the docs: queued, running, succeeded, failed, cancelled. `success` and `expired` are tolerated
// but UNVERIFIED (A-V18-T06-1). A task body is `{task:{…}}` or flat (`response_format`); both are read.
import type { KineError } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { tagMeta } from '../http';
import type { ProviderResult, ProviderStatus, ReconcileCandidate } from '../types';
import type { MinimaxClient } from './client';
import { MINIMAX_PROVIDER, mapMinimaxError } from './errors';

/** Ids per list call; `page_size` 20, its documented maximum is UNVERIFIED (05 §1). */
export const LIST_PAGE_SIZE = 20;
const LIST_PATH = '/v2/query/video_generation';
const SUBMIT_PATH = '/v2/video_generation';

const asObject = (v: unknown): Record<string, unknown> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

/** The task object of a query response in either shape. */
export function taskOf(body: unknown): Record<string, unknown> | undefined {
  const o = asObject(body);
  return asObject(o?.['task']) ?? o;
}

function errorOf(task: Record<string, unknown>, at: number, redact: readonly string[]): KineError {
  const e = asObject(task['error']);
  if (e === undefined) return kineError('provider_error', 'The provider reported the task as failed', { retryable: true, scope: 'card', provider: MINIMAX_PROVIDER, at }).kine;
  return mapMinimaxError(200, { error: e }, 'after_send', at, redact);
}

/** `ProviderStatus` of one task body. An unrecognized string is never terminal. */
export function toStatus(body: unknown, at: number, redact: readonly string[] = []): ProviderStatus {
  const task = taskOf(body) ?? {};
  const raw = typeof task['status'] === 'string' ? task['status'] : 'unknown';
  if (raw === 'succeeded' || raw === 'success') {
    const url = str(asObject(task['content'])?.['url']);
    if (url === undefined) return { state: 'running', raw }; // a success without content.url is still processing
    const usage: Record<string, number> = {};
    for (const [k, v] of Object.entries(asObject(task['usage']) ?? {})) if (typeof v === 'number') usage[k] = v;
    return { state: 'succeeded', raw, result: { outputs: [{ url, mime: 'video/mp4' }], ...(Object.keys(usage).length > 0 ? { usage } : {}) } };
  }
  if (raw === 'failed') return { state: 'failed', raw, error: errorOf(task, at, redact) };
  if (raw === 'queued' || raw === 'running' || raw === 'cancelled' || raw === 'expired') return { state: raw, raw };
  return { state: 'running', raw };
}

export function extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
  if ('outputs' in s) return s;
  if (s.result === undefined) throw kineError('internal', `No result on a ${s.state} task`, {});
  return s.result;
}

export interface MinimaxTasks {
  submitTask(body: unknown, o: { signal: AbortSignal }): Promise<string>;
  getStatus(id: string, signal?: AbortSignal): Promise<ProviderStatus>;
  getStatuses(ids: readonly string[]): Promise<Map<string, ProviderStatus>>;
  listForReconcile(q: { model: string; since: number; until: number }): Promise<ReconcileCandidate[]>;
  cancel(id: string): Promise<'cancelled' | 'not_cancellable'>;
}

export interface MinimaxTasksOptions {
  now?: () => number;
  /** Key to strip from poll-time provider text. */
  redact?: () => Promise<readonly string[]>;
}

export function createMinimaxTasks(client: MinimaxClient, opts: MinimaxTasksOptions = {}): MinimaxTasks {
  const now = opts.now ?? Date.now;
  const redact = async () => (await opts.redact?.()) ?? [];

  return {
    async submitTask(body, o) {
      const res = await client.request('POST', SUBMIT_PATH, { body, signal: o.signal });
      const id = str(asObject(res.json)?.['task_id']);
      if (id === undefined) {
        // 2xx without a task id: the provider may have created it -> the submitter makes the attempt `unknown`.
        throw tagMeta(kineError('submit_unconfirmed', 'The provider accepted the request but returned no task id', { scope: 'card', provider: MINIMAX_PROVIDER, at: now() }), {
          phase: 'after_send',
          status: res.status,
        });
      }
      return id;
    },

    async getStatus(id, signal) {
      return toStatus((await client.getTask(id, signal)).json, now(), await redact());
    },

    async getStatuses(ids) {
      const out = new Map<string, ProviderStatus>();
      const hide = await redact();
      for (let i = 0; i < ids.length; i += LIST_PAGE_SIZE) {
        // Repeated `filter.task_ids` keys: the array encoding is undocumented (UNVERIFIED, A-V18-T06-2).
        const q = ids.slice(i, i + LIST_PAGE_SIZE).map((id) => `filter.task_ids=${encodeURIComponent(id)}`);
        const res = await client.request('GET', `${LIST_PATH}?${q.join('&')}&page_size=${LIST_PAGE_SIZE}`);
        const items = asObject(res.json)?.['items'];
        if (!Array.isArray(items)) continue;
        for (const it of items) {
          const id = str(taskOf(it)?.['id']);
          if (id !== undefined) out.set(id, toStatus(it, now(), hide));
        }
      }
      return out;
    },

    async listForReconcile(q) {
      // Only the last 7 days are listed (wire §2); the window filter here is on creation time, the parameter match stays in reconcileAttempt.
      const res = await client.request('GET', `${LIST_PATH}?filter.model=${encodeURIComponent(q.model)}&page_size=${LIST_PAGE_SIZE}`);
      const items = asObject(res.json)?.['items'];
      const out: ReconcileCandidate[] = [];
      if (!Array.isArray(items)) return out;
      for (const it of items) {
        const t = taskOf(it);
        const id = str(t?.['id']);
        const created = t?.['created_at'];
        if (t === undefined || id === undefined || typeof created !== 'number') continue;
        const createdAt = created * 1000; // unix seconds
        if (createdAt < q.since || createdAt > q.until) continue;
        const ratio = str(t['ratio']); // may be ""
        out.push({
          providerJobId: id,
          createdAt,
          ...(str(t['resolution']) !== undefined ? { resolution: t['resolution'] } : {}),
          ...(ratio !== undefined ? { ratio } : {}),
          ...(typeof t['duration'] === 'number' ? { duration: t['duration'] } : {}),
        });
      }
      return out;
    },

    async cancel(id) {
      try {
        const res = await client.request('DELETE', `${SUBMIT_PATH}/${encodeURIComponent(id)}`);
        // `action: deleted` = a finished task's record was removed; nothing was cancelled.
        return asObject(res.json)?.['action'] === 'deleted' ? 'not_cancellable' : 'cancelled';
      } catch (e) {
        if (e instanceof KineErrorException) return 'not_cancellable'; // running / already cancelled: HTTP status undocumented (A-V18-T06-3)
        throw e;
      }
    },
  };
}
