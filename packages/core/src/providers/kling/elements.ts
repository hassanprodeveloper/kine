// Kling element (identity) create + poll (05 §8 "Kling elements"; source https://kling.ai/document-api/api/video/3-0-omni/elements.md).
// Request fields from the spec row; the response envelope and image encoding are UNVERIFIED (A-V14-T03-2), pinned by the contract test.
import { kineError } from '../../errors';
import type { KlingClient } from './client';
import { KLING_PROVIDER } from './errors';

export const ELEMENTS_PATH = '/v1/general/advanced-custom-elements';
export const ELEMENT_NAME_MAX = 20;
export const ELEMENT_POLL_INTERVAL_MS = 5_000;
export const ELEMENT_POLL_TIMEOUT_MS = 10 * 60_000;

/** Deterministic: trim, collapse spaces, cut to 20 characters (no ellipsis; the name is also the `@name` handle). */
export const elementName = (name: string): string => name.trim().replace(/\s+/g, ' ').slice(0, ELEMENT_NAME_MAX).trimEnd();

export interface ElementImages {
  /** Headshot crop. */
  frontal: string;
  /** 1-3 crops (front body, back). */
  refer: string[];
}

interface Envelope {
  data?: { task_id?: string; task_status?: string; task_status_msg?: string; task_result?: { elements?: { element_id?: string }[] } };
}

const bad = (message: string, at: number) => kineError('provider_error', message, { scope: 'provider', provider: KLING_PROVIDER, at });

/** Starts the element task; returns the task id. */
export async function createElement(client: KlingClient, a: { name: string; images: ElementImages; signal?: AbortSignal }, now: () => number = Date.now): Promise<string> {
  if (a.images.refer.length < 1 || a.images.refer.length > 3) throw kineError('invalid_request', 'A Kling element needs 1 to 3 reference images', { at: now() });
  const r = await client.request('POST', ELEMENTS_PATH, {
    body: { element_name: elementName(a.name), reference_type: 'image_refer', frontal_image: a.images.frontal, refer_images: a.images.refer.map((image_url) => ({ image_url })) },
    ...(a.signal ? { signal: a.signal } : {}),
  });
  const id = (r.json as Envelope).data?.task_id;
  if (typeof id !== 'string' || id.length === 0) throw bad('Kling returned no element task id', now());
  return id;
}

export type ElementPoll = { status: 'processing' } | { status: 'active'; elementId: string } | { status: 'failed'; reason: string };

export async function getElement(client: KlingClient, taskId: string, signal?: AbortSignal): Promise<ElementPoll> {
  const r = await client.request('GET', `${ELEMENTS_PATH}/${encodeURIComponent(taskId)}`, signal ? { signal } : {});
  const d = (r.json as Envelope).data;
  if (d?.task_status === 'succeed') {
    const elementId = d.task_result?.elements?.[0]?.element_id;
    return typeof elementId === 'string' ? { status: 'active', elementId } : { status: 'failed', reason: 'Kling finished without an element id' };
  }
  if (d?.task_status === 'failed') return { status: 'failed', reason: d.task_status_msg ?? 'Kling could not create the element' };
  return { status: 'processing' };
}

/** Create, then poll until `succeed`/`failed` or the timeout. */
export async function registerElement(
  client: KlingClient,
  a: { name: string; images: ElementImages; signal?: AbortSignal; intervalMs?: number; timeoutMs?: number; sleep?(ms: number): Promise<void>; now?(): number },
): Promise<{ taskId: string } & ElementPoll> {
  const now = a.now ?? Date.now;
  const sleep = a.sleep ?? ((ms: number) => new Promise<void>((res) => setTimeout(res, ms)));
  const taskId = await createElement(client, a, now);
  const deadline = now() + (a.timeoutMs ?? ELEMENT_POLL_TIMEOUT_MS);
  for (;;) {
    const p = await getElement(client, taskId, a.signal);
    if (p.status !== 'processing') return { taskId, ...p };
    if (now() >= deadline) return { taskId, status: 'failed', reason: 'Kling element timed out' };
    await sleep(a.intervalMs ?? ELEMENT_POLL_INTERVAL_MS);
  }
}
