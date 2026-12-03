// Seedance adapter (05 §3, 06 §3.1, 07 §8; Q-1-8, Q-1-52, Q-1-65, Q-1-66, DL-29, DL-32).
// One class per provider family, parameterized by manifest. Pure apart from submit/getStatus.
// Create/get paths and the task-id field (`id ?? task_id`) are production-observed (Q-1-52); `return_last_frame`,
// `execution_expires_after`, `content.last_frame_url`, `usage` and the list endpoint are docs-only, UNVERIFIED.
import type { KineError, ModelManifest, ParamSpec, ShotCut, ShotSpec } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { formatShotPrompt, type ShotFormatContext } from '../../prompt/format';
import { tagMeta } from '../http';
import { evaluateRules } from '../rules';
import type {
  FormattedPrompt,
  GenerationRequest,
  ModelAdapter,
  PreflightIssue,
  ProviderPayload,
  ProviderResult,
  ProviderStatus,
  ReconcileCandidate,
  ResolvedRef,
} from '../types';
import type { BytePlusClient } from './client';
import { BYTEPLUS_PROVIDER, mapBytePlusError } from './errors';

/** A resolved reference with the per-file facts `validate()` needs (Q-1-65/66). */
export type SeedanceRef = ResolvedRef & { width?: number; height?: number; format?: string };
/** `GenerationRequest` has no prompt or per-file data yet (05 §5/§7 land in slice 2); the thin path carries them here. */
export type SeedanceRequest = GenerationRequest & { prompt?: string; refFiles?: SeedanceRef[] };

/** 07 §2: more than 8 jobs in flight are polled with one list-by-ids call. */
export const LIST_BY_IDS_THRESHOLD = 8;
/** `page_size` ≤ 500 (05 §1 endpoints table). */
const LIST_PAGE_SIZE = 500;
/** `content.video_url` is valid for 24 h (06 §3.1). */
const RESULT_URL_TTL_MS = 24 * 60 * 60 * 1000;

const SUCCESS_STATES = new Set(['succeeded', 'succeed', 'completed']); // synonyms tolerated (Q-1-52)
const KNOWN_STATES = new Set(['queued', 'running', 'failed', 'cancelled', 'expired']);

const invalid = (message: string, at: number): KineErrorException => kineError('invalid_request', message, { scope: 'card', provider: BYTEPLUS_PROVIDER, at });

const isBasic = (p: ParamSpec): boolean => p.group === 'basic' && !p.fixed && !p.hidden && p.showWhen === undefined;
const show = (v: unknown): string => (typeof v === 'string' ? JSON.stringify(v.slice(0, 40)) : String(v).slice(0, 40));

/** Effective param values: manifest defaults for fixed/optional params, draft forced off without native draft. */
export function resolveParams(manifest: ModelManifest, given: Record<string, unknown>): { values: Record<string, unknown>; issues: PreflightIssue[] } {
  const values: Record<string, unknown> = {};
  const issues: PreflightIssue[] = [];
  const bad = (message: string) => issues.push({ ruleId: 'PARAM', severity: 'block', message });
  for (const p of manifest.params) {
    let v: unknown = p.fixed ? p.default : given[p.key];
    if (p.key === 'draft' && manifest.capabilities.draft.kind !== 'native') v = false; // no native draft: never a draft
    if (v === undefined || v === null) {
      if (isBasic(p)) {
        bad(`${p.label} is missing`);
        continue;
      }
      v = p.default;
    }
    const inOptions = p.options?.some((o) => o.value === v) ?? false;
    switch (p.type) {
      case 'enum':
        if (!inOptions) bad(`${p.label} ${show(v)} is not supported by ${manifest.displayName}`);
        break;
      case 'int':
      case 'number': {
        const ok =
          typeof v === 'number' &&
          Number.isFinite(v) &&
          (p.type === 'number' || Number.isInteger(v)) &&
          (inOptions || ((p.min === undefined || v >= p.min) && (p.max === undefined || v <= p.max)));
        if (!ok) bad(`${p.label} ${show(v)} is outside ${p.min ?? '-'}..${p.max ?? '-'} for ${manifest.displayName}`);
        break;
      }
      case 'bool':
        if (typeof v !== 'boolean') bad(`${p.label} must be true or false`);
        break;
      case 'string':
        if (typeof v !== 'string') bad(`${p.label} must be text`);
        break;
    }
    values[p.key] = v;
  }
  return { values, issues };
}

const AUDIO_MIME_FORMAT: Record<string, string> = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav' };

/** Per-file limits from `capabilities.refs.{video,audio,image,imageMaxBytes}` (Q-1-65/66). Rules SE-5/6/8 only count. */
export function validateRefFiles(manifest: ModelManifest, files: readonly SeedanceRef[]): PreflightIssue[] {
  const lim = manifest.capabilities.refs;
  const out: PreflightIssue[] = [];
  const bad = (ruleId: string, message: string) => out.push({ ruleId, severity: 'block', message });
  const num = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

  const timed = (kind: 'video' | 'audio', ruleId: string, l: { minSec: number; maxSec: number; totalMaxSec: number; maxBytes: number; formats?: string[] } | undefined) => {
    const list = files.filter((f) => f.kind === kind);
    if (list.length === 0 || l === undefined) return;
    let total = 0;
    list.forEach((f, i) => {
      const n = `${kind} reference ${i + 1}`;
      if (!num(f.durationSec)) bad(ruleId, `${n} has no known duration`);
      else {
        total += f.durationSec;
        if (f.durationSec < l.minSec || f.durationSec > l.maxSec) bad(ruleId, `${n} must be ${l.minSec}-${l.maxSec} s`);
      }
      if (!num(f.bytes)) bad(ruleId, `${n} has no known size`);
      else if (f.bytes > l.maxBytes) bad(ruleId, `${n} is over ${l.maxBytes / 1_000_000} MB`);
      if (l.formats !== undefined) {
        const fmt = f.format ?? (f.mime !== undefined ? AUDIO_MIME_FORMAT[f.mime] : undefined);
        if (fmt === undefined || !l.formats.includes(fmt)) bad(ruleId, `${n} must be ${l.formats.join(' or ')}`);
      }
    });
    if (total > l.totalMaxSec) bad(ruleId, `${kind} references total ${total} s, over the ${l.totalMaxSec} s limit`);
  };
  timed('video', 'SE-5', lim.video);
  timed('audio', 'SE-6', lim.audio);

  const img = lim.image;
  files
    .filter((f) => f.kind === 'image')
    .forEach((f, i) => {
      if (img === undefined) return;
      const n = `image reference ${i + 1}`;
      if (!num(f.width) || !num(f.height) || f.width <= 0 || f.height <= 0) bad('SE-8', `${n} has no known size in pixels`);
      else {
        const ratio = f.width / f.height;
        if (ratio < img.minRatio || ratio > img.maxRatio) bad('SE-8', `${n} aspect ratio must be ${img.minRatio}-${img.maxRatio}`);
        if (Math.min(f.width, f.height) < img.minSidePx || Math.max(f.width, f.height) > img.maxSidePx)
          bad('SE-8', `${n} sides must be ${img.minSidePx}-${img.maxSidePx} px`);
      }
      const max = lim.imageMaxBytes;
      if (!num(f.bytes)) bad('SE-8', `${n} has no known file size`);
      else if (max !== undefined && f.bytes > max) bad('SE-8', `${n} is over ${max / 1_000_000} MB`);
    });
  return out;
}

const ROLE: Partial<Record<ResolvedRef['kind'], { type: 'image_url' | 'video_url' | 'audio_url'; role: string }>> = {
  first_frame: { type: 'image_url', role: 'first_frame' },
  last_frame: { type: 'image_url', role: 'last_frame' },
  image: { type: 'image_url', role: 'reference_image' },
  video: { type: 'video_url', role: 'reference_video' },
  audio: { type: 'audio_url', role: 'reference_audio' },
};
const REFERENCE_KINDS: ReadonlySet<ResolvedRef['kind']> = new Set(['image', 'video', 'audio']);

interface TaskBody {
  id?: unknown;
  task_id?: unknown;
  status?: unknown;
  content?: { video_url?: unknown; last_frame_url?: unknown } | null;
  usage?: unknown;
  error?: unknown;
  updated_at?: unknown;
}

const asObject = (v: unknown): Record<string, unknown> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

export interface SeedanceAdapterOptions {
  now?: () => number;
  /** Lets poll-time provider text be redacted of the API key (create-time errors are redacted by the client). */
  secrets?: SecretStore;
}

export class SeedanceAdapter implements ModelAdapter {
  readonly mode = 'async' as const;
  private readonly now: () => number;
  private readonly secrets: SecretStore | undefined;

  constructor(
    readonly manifest: ModelManifest,
    private readonly client: BytePlusClient,
    opts: SeedanceAdapterOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.secrets = opts.secrets;
  }

  /** Finalize (06 §3.1, SE-3): the request carries the draft's task id and the final resolution, nothing else. */
  private finalizeOf(req: SeedanceRequest): { draftId: string; resolution: string } | undefined {
    const id = req.params['draft_task_id'];
    if (typeof id !== 'string' || id === '') return undefined;
    return { draftId: id, resolution: String(req.params['resolution']) };
  }

  validate(req: SeedanceRequest): PreflightIssue[] {
    const fin = this.finalizeOf(req);
    if (fin !== undefined) {
      const allowed = this.manifest.capabilities.draft.finalResolutions ?? [];
      return this.manifest.capabilities.draft.kind === 'native' && allowed.includes(fin.resolution)
        ? []
        : [{ ruleId: 'SE-3', severity: 'block', message: `Finalize requires ${allowed.join(' or ')}.` }];
    }
    const { values, issues } = resolveParams(this.manifest, req.params);
    const issuesOut = [...issues];
    if (req.prompt !== undefined && req.prompt.trim() === '') issuesOut.push({ ruleId: 'PROMPT', severity: 'block', message: 'The prompt is empty' });
    // Rules see the effective params (draft forced off where unsupported); invalid params are already reported above.
    issuesOut.push(...evaluateRules(this.manifest, { ...req, params: { ...req.params, ...values } }));
    issuesOut.push(...validateRefFiles(this.manifest, req.refFiles ?? []));
    return issuesOut;
  }

  formatPrompt(spec: ShotSpec, cuts: readonly ShotCut[], ctx: ShotFormatContext): FormattedPrompt {
    // The one formatter (05 §6); the shot's `prompt_override` travels in `ctx.promptOverride`.
    return formatShotPrompt(spec, cuts, ctx);
  }

  buildPayload(req0: SeedanceRequest, refs0: ResolvedRef[]): ProviderPayload {
    // DL-34: frame mode (a first and/or last frame) drops the look/reference refs and sends `ratio=adaptive` (SE-1, SE-2).
    const frameMode = refs0.some((r) => r.kind === 'first_frame' || r.kind === 'last_frame');
    const refs = frameMode ? refs0.filter((r) => r.kind === 'first_frame' || r.kind === 'last_frame') : refs0;
    const req: SeedanceRequest = frameMode
      ? { ...req0, params: { ...req0.params, ratio: 'adaptive' }, refs: { images: 0, videos: 0, audios: 0 }, refFiles: refs }
      : req0;
    const block = this.validate({ ...req, refFiles: req.refFiles ?? refs }).find((i) => i.severity === 'block');
    if (block !== undefined) throw invalid(block.message, this.now());
    const fin = this.finalizeOf(req);
    if (fin !== undefined) {
      // No prompt, refs, seed, duration, ratio, audio or reference type are resent; omitted settings use model defaults.
      const out: ProviderPayload = {
        model: this.manifest.providerModelId,
        content: [{ type: 'draft_task', draft_task: { id: fin.draftId } }],
        resolution: fin.resolution,
      };
      for (const p of this.manifest.params) if (p.fixed && p.default !== undefined) out[p.providerField] = p.default;
      return out;
    }
    const prompt = req.prompt;
    if (prompt === undefined) throw invalid('The prompt is missing', this.now());
    const { values } = resolveParams(this.manifest, req.params);
    const content: unknown[] = [{ type: 'text', text: prompt }];
    for (const r of refs) {
      const shape = ROLE[r.kind];
      if (shape === undefined) continue;
      if (r.url === undefined) throw invalid(`${r.token} has no url`, this.now());
      content.push({ type: shape.type, [shape.type]: { url: r.url }, role: shape.role });
    }
    const hasReferences = refs.some((r) => REFERENCE_KINDS.has(r.kind));

    const payload: ProviderPayload = { model: this.manifest.providerModelId, content };
    for (const p of this.manifest.params) {
      const v = values[p.key];
      if (p.key === 'omni_reference_task_type' && !hasReferences) continue; // sent only with references (Q-1-52)
      if (p.key === 'draft' && v !== true) continue;
      if (p.key === 'output_format' && v === p.default) continue; // B ruling: omit at the default (mp4)
      payload[p.providerField] = v; // `seed` has no manifest param, so it is never sent
    }
    return payload;
  }

  async submit(
    p: ProviderPayload,
    o: { idemKey: string; signal: AbortSignal },
  ): Promise<{ kind: 'accepted'; providerJobId: string; expiresAt?: number }> {
    // BytePlus has no client-reference field (07 unknown submits), so `o.idemKey` is not sent.
    const res = await this.client.request('POST', this.manifest.endpoint, { body: p, signal: o.signal });
    const body = asObject(res.json) as TaskBody | undefined;
    const id = str(body?.id) ?? str(body?.task_id); // Q-1-52
    if (id === undefined) {
      // 2xx without a task id: the provider may have created it (DL-29) -> the submitter makes it `unknown`.
      throw tagMeta(
        kineError('submit_unconfirmed', 'The provider accepted the request but returned no task id', { scope: 'card', provider: BYTEPLUS_PROVIDER, at: this.now() }),
        { phase: 'after_send', status: res.status },
      );
    }
    const ttl = typeof p['execution_expires_after'] === 'number' ? p['execution_expires_after'] : undefined;
    return { kind: 'accepted', providerJobId: id, ...(ttl !== undefined ? { expiresAt: this.now() + ttl * 1000 } : {}) };
  }

  async getStatus(ids: string[]): Promise<Map<string, ProviderStatus>> {
    const out = new Map<string, ProviderStatus>();
    if (ids.length === 0) return out;
    let bodies: Array<[string | undefined, unknown]>;
    if (ids.length > LIST_BY_IDS_THRESHOLD) {
      // Docs-only, UNVERIFIED (Q-1-52): list-by-ids, response `{ items, total }`.
      bodies = [];
      for (let i = 0; i < ids.length; i += LIST_PAGE_SIZE) {
        const query = ids.slice(i, i + LIST_PAGE_SIZE).map((id) => `filter.task_ids=${encodeURIComponent(id)}`);
        const res = await this.client.request('GET', `${this.manifest.endpoint}?${query.join('&')}&page_size=${LIST_PAGE_SIZE}`);
        const items = asObject(res.json)?.['items'];
        if (Array.isArray(items)) for (const it of items) bodies.push([undefined, it]);
      }
    } else {
      bodies = await Promise.all(
        ids.map(async (id): Promise<[string, unknown]> => [id, (await this.client.request('GET', `${this.manifest.endpoint}/${encodeURIComponent(id)}`)).json]),
      );
    }
    const key = await this.secrets?.get(BYTEPLUS_PROVIDER, 'api_key');
    const redact = key ? [key] : [];
    for (const [requested, b] of bodies) {
      const body = asObject(b) as TaskBody | undefined;
      if (body === undefined) continue;
      const id = requested ?? str(body.id) ?? str(body.task_id);
      if (id !== undefined) out.set(id, this.toStatus(body, redact));
    }
    return out;
  }

  /** 07 reconcile: `GET …/tasks?filter.model=<model>&page_size=100` (QPS 1), kept to the submit window. shortcut: first page only, upgrade when a window can exceed 100 tasks. */
  async listForReconcile(q: { model: string; since: number; until: number; idemKey: string }): Promise<ReconcileCandidate[]> {
    const res = await this.client.request('GET', `${this.manifest.endpoint}?filter.model=${encodeURIComponent(this.manifest.providerModelId)}&page_size=100`);
    const items = asObject(res.json)?.['items'];
    const out: ReconcileCandidate[] = [];
    if (!Array.isArray(items)) return out;
    for (const it of items) {
      const b = asObject(it);
      const id = str(b?.['id']) ?? str(b?.['task_id']);
      const created = b?.['created_at'];
      if (b === undefined || id === undefined || typeof created !== 'number') continue;
      const createdAt = created * 1000; // unix seconds
      if (createdAt < q.since || createdAt > q.until) continue;
      out.push({ providerJobId: id, createdAt, resolution: b['resolution'], ratio: b['ratio'], duration: b['duration'], draft: b['draft'] });
    }
    return out;
  }

  extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
    if ('outputs' in s) return s;
    if (s.result === undefined) throw kineError('internal', `No result on a ${s.state} task`, { at: this.now() });
    return s.result;
  }

  private toStatus(body: TaskBody, redact: readonly string[]): ProviderStatus {
    const raw = typeof body.status === 'string' ? body.status : 'unknown';
    if (SUCCESS_STATES.has(raw)) {
      const url = str(body.content?.video_url);
      // A success without content.video_url is still processing, never failed (Q-1-52).
      if (url === undefined) return { state: 'running', raw };
      return { state: 'succeeded', raw, result: this.resultOf(body, url) };
    }
    if (raw === 'failed') return { state: 'failed', raw, error: this.errorOf(body, redact) };
    if (KNOWN_STATES.has(raw)) return { state: raw as ProviderStatus['state'], raw };
    return { state: 'running', raw }; // an unrecognized status is never treated as terminal
  }

  private resultOf(body: TaskBody, url: string): ProviderResult {
    const usage: Record<string, number> = {};
    for (const [k, v] of Object.entries(asObject(body.usage) ?? {})) if (typeof v === 'number') usage[k] = v;
    const lastFrame = str(body.content?.last_frame_url);
    const doneAt = typeof body.updated_at === 'number' ? body.updated_at * 1000 : this.now(); // docs-only, UNVERIFIED
    return {
      outputs: [{ url, mime: 'video/mp4' }],
      urlExpiresAt: doneAt + RESULT_URL_TTL_MS,
      ...(lastFrame !== undefined ? { lastFrameUrl: lastFrame } : {}),
      ...(Object.keys(usage).length > 0 ? { usage } : {}),
    };
  }

  private errorOf(body: TaskBody, redact: readonly string[]): KineError {
    const e = asObject(body.error);
    if (e === undefined) return kineError('provider_error', 'The provider reported the task as failed', { retryable: true, scope: 'card', provider: BYTEPLUS_PROVIDER, at: this.now() }).kine;
    // Poll-time errors share the create-time error body shape (Q-1-52); the status field is irrelevant to the mapping here.
    return mapBytePlusError(200, { error: e }, 'after_send', this.now(), redact);
  }
}

export function createSeedanceAdapter(manifest: ModelManifest, client: BytePlusClient, opts: SeedanceAdapterOptions = {}): SeedanceAdapter {
  return new SeedanceAdapter(manifest, client, opts);
}

