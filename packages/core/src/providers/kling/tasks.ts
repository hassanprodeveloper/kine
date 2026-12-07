// Kling tasks layer (V18-T04; 05 §1 "Endpoints used" Kling row, 06 §3.2, 07 §3). Wire facts: docs/research/v18-kling-wire.md.
// Create answers `data.id`; query answers `data: [task]` with `status` submitted|processing|succeeded|failed and `outputs[].url`.
import { kineError } from '../../errors';
import type { ProviderResult, ProviderStatus } from '../types';
import type { KlingClient } from './client';
import { mapKlingError } from './errors';

/** Kling batch status call takes up to 50 ids (07 §3). */
export const KLING_IDS_PER_CALL = 50;

export interface KlingTask {
  id: string;
  status: string;
  message?: string;
  externalId?: string;
  outputs: Array<{ url: string }>;
}

export interface KlingTasks {
  submitTask(
    path: string,
    body: Record<string, unknown>,
    o: { idemKey: string; signal?: AbortSignal },
  ): Promise<{ providerJobId: string }>;
  getStatuses(ids: string[], signal?: AbortSignal): Promise<Map<string, ProviderStatus>>;
  findByExternalId(idemKey: string, signal?: AbortSignal): Promise<KlingTask | undefined>;
  extractResult(s: ProviderStatus | ProviderResult): ProviderResult;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

function parseTask(v: unknown): KlingTask | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const t = v as Record<string, unknown>;
  const id = str(t['id']);
  if (id === undefined) return undefined;
  const outputs: Array<{ url: string }> = [];
  if (Array.isArray(t['outputs'])) {
    for (const o of t['outputs']) {
      const url = str((o as { url?: unknown } | null)?.url);
      if (url !== undefined) outputs.push({ url });
    }
  }
  const message = str(t['message']);
  const externalId = str(t['external_id']);
  return { id, status: str(t['status']) ?? 'unknown', ...(message ? { message } : {}), ...(externalId ? { externalId } : {}), outputs };
}

function dataList(json: unknown): KlingTask[] {
  const data = (json as { data?: unknown } | undefined)?.data;
  if (!Array.isArray(data)) return [];
  return data.map(parseTask).filter((t): t is KlingTask => t !== undefined);
}

export function createKlingTasks(client: KlingClient, opts: { now?: () => number } = {}): KlingTasks {
  const now = opts.now ?? Date.now;

  function toStatus(t: KlingTask): ProviderStatus {
    switch (t.status) {
      case 'submitted':
        return { state: 'queued', raw: t.status };
      case 'processing':
        return { state: 'running', raw: t.status };
      case 'succeeded':
        // A success without an output url is still running, never failed.
        if (t.outputs.length === 0) return { state: 'running', raw: t.status };
        return { state: 'succeeded', raw: t.status, result: { outputs: t.outputs.map((o) => ({ url: o.url, mime: 'video/mp4' })) } };
      case 'failed':
        return { state: 'failed', raw: t.status, error: mapKlingError(500, { message: t.message }, 'after_send', now()) };
      default:
        return { state: 'running', raw: t.status }; // an unknown status is never terminal
    }
  }

  return {
    async submitTask(path, body, o) {
      const options = { ...(body['options'] as Record<string, unknown> | undefined), external_task_id: o.idemKey };
      const res = await client.request('POST', path, { body: { ...body, options }, ...(o.signal ? { signal: o.signal } : {}) });
      const id = str((res.json as { data?: { id?: unknown } } | undefined)?.data?.id);
      if (id === undefined) throw kineError('provider_error', 'Kling accepted the task but returned no task id', { at: now() });
      return { providerJobId: id };
    },
    async getStatuses(ids, signal) {
      const out = new Map<string, ProviderStatus>();
      for (let i = 0; i < ids.length; i += KLING_IDS_PER_CALL) {
        const res = await client.getTasks(ids.slice(i, i + KLING_IDS_PER_CALL), signal);
        for (const t of dataList(res.json)) out.set(t.id, toStatus(t));
      }
      return out;
    },
    async findByExternalId(idemKey, signal) {
      const res = await client.request('GET', `/tasks?external_task_ids=${encodeURIComponent(idemKey)}`, signal ? { signal } : {});
      return dataList(res.json)[0];
    },
    extractResult(s) {
      if ('outputs' in s) return s;
      if (s.result === undefined) throw kineError('internal', `No result on a ${s.state} task`, { at: now() });
      return s.result;
    },
  };
}
