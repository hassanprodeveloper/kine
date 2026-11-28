// Seedream 5.5 adapter (05 §3, 06 §2.2, 07 §2/§9; Q-2-1, Q-2-17, Q-2-47, Q-2-63, DL-29, DL-32).
// Synchronous: `submit` blocks until the image arrives and returns `completed`. Endpoint, `response_format:"url"`
// (b64_json handled), refs in `image`, exact `WxH` size, no seed, `background`, `usage.generated_images` are
// production-observed (owner production integration, 2026-11-28); output_format/watermark and the other usage keys are
// docs-only, UNVERIFIED (S1.7, live check G2-A).
import type { ModelManifest } from '@kine/schema';
import { kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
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
  ResolvedRef,
} from '../types';
import type { BytePlusClient } from './client';
import { BYTEPLUS_PROVIDER } from './errors';
import { resolveParams } from './seedance';

/** 05 §1: 180 s for sync image calls (connect timeout stays 10 s in the client). */
export const SYNC_TIMEOUT_MS = 180_000;
/** `data[].url` is valid for 24 h (05 §8, 07 §9). */
const RESULT_URL_TTL_MS = 24 * 60 * 60 * 1000;
/** Custom `WxH` limits for 5.5 (06 §1 row 5; S1.7 "STILL UNVERIFIED", `params.size` in the manifest's unverified[]). */
const MIN_PIXELS = 921_600;
const MAX_PIXELS = 8_294_400;
const MIN_RATIO = 1 / 16;
const MAX_RATIO = 16;

const MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg' };

/** `GenerationRequest` has no prompt yet (05 §6 lands with 2.06); sheet requests carry it here like Seedance's. */
export type SeedreamRequest = GenerationRequest & { prompt?: string };

const asObject = (v: unknown): Record<string, unknown> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

function sizeProblem(manifest: ModelManifest, size: unknown): string | undefined {
  if (typeof size !== 'string') return 'Size must be text';
  if (manifest.capabilities.resolutions.includes(size)) return undefined;
  const m = /^(\d+)x(\d+)$/.exec(size);
  if (m === null) return `Size ${JSON.stringify(size.slice(0, 20))} is not ${manifest.capabilities.resolutions.join(', ')} or an exact WxH`;
  const w = Number(m[1]);
  const h = Number(m[2]);
  const ratio = w / h;
  if (!(w > 0 && h > 0) || w * h < MIN_PIXELS || w * h > MAX_PIXELS) return `Size ${size} must have ${MIN_PIXELS}-${MAX_PIXELS} pixels`;
  if (ratio < MIN_RATIO || ratio > MAX_RATIO) return `Size ${size} must have an aspect ratio between 1/16 and 16`;
  return undefined;
}

export interface SeedreamAdapterOptions {
  now?: () => number;
  /** Lets provider text be redacted of the API key (create-time errors are redacted by the client). */
  secrets?: SecretStore;
}

export class SeedreamAdapter implements ModelAdapter {
  readonly mode = 'sync' as const;
  private readonly now: () => number;

  constructor(
    readonly manifest: ModelManifest,
    private readonly client: BytePlusClient,
    opts: SeedreamAdapterOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
  }

  validate(req: SeedreamRequest): PreflightIssue[] {
    const { values, issues } = resolveParams(this.manifest, req.params);
    const out = [...issues];
    const size = sizeProblem(this.manifest, values['size']);
    if (values['size'] !== undefined && size !== undefined) out.push({ ruleId: 'PARAM', severity: 'block', message: size });
    if (req.prompt !== undefined && req.prompt.trim() === '') out.push({ ruleId: 'PROMPT', severity: 'block', message: 'The prompt is empty' });
    // Soft cap, UNVERIFIED (06 §2.2): the docs only recommend a length.
    else if (req.prompt !== undefined && req.prompt.length > this.manifest.capabilities.prompt.maxChars)
      out.push({ ruleId: 'PROMPT', severity: 'warn', message: `The prompt is over ${this.manifest.capabilities.prompt.maxChars} characters; the provider may shorten or reject it` });
    out.push(...evaluateRules(this.manifest, { ...req, params: { ...req.params, ...values } }));
    return out;
  }

  formatPrompt(): FormattedPrompt {
    // Sheet prompts come from the 2.06 template; the request carries the finished text.
    throw kineError('internal', 'Seedream formatPrompt is not used: the sheet template builds the prompt', { at: this.now() });
  }

  buildPayload(req: SeedreamRequest, refs: ResolvedRef[]): ProviderPayload {
    const block = this.validate(req).find((i) => i.severity === 'block');
    if (block !== undefined) throw kineError('invalid_request', block.message, { scope: 'card', provider: BYTEPLUS_PROVIDER, at: this.now() });
    if (req.prompt === undefined) throw kineError('invalid_request', 'The prompt is missing', { scope: 'card', provider: BYTEPLUS_PROVIDER, at: this.now() });
    const { values } = resolveParams(this.manifest, req.params);
    const payload: ProviderPayload = { model: this.manifest.providerModelId, prompt: req.prompt };
    const urls = refs.filter((r) => r.kind === 'image').map((r) => {
      if (r.url === undefined) throw kineError('invalid_request', `${r.token} has no url`, { scope: 'card', provider: BYTEPLUS_PROVIDER, at: this.now() });
      return r.url;
    });
    if (urls.length > 0) payload['image'] = urls.length === 1 ? urls[0] : urls; // string or array (R-P4)
    for (const p of this.manifest.params) payload[p.providerField] = values[p.key]; // `seed` has no manifest param, so it is never sent
    return payload;
  }

  async submit(p: ProviderPayload, o: { idemKey: string; signal: AbortSignal }): Promise<{ kind: 'completed'; result: ProviderResult }> {
    // No client-reference field exists, so `o.idemKey` is not sent. The call is never retried (DL-29).
    const res = await this.client.request('POST', this.manifest.endpoint, { body: p, signal: o.signal, timeoutMs: SYNC_TIMEOUT_MS });
    const body = asObject(res.json);
    const data = body?.['data'];
    const item = Array.isArray(data) ? asObject(data[0]) : undefined;
    const url = str(item?.['url']);
    const b64 = str(item?.['b64_json']);
    if (url === undefined && b64 === undefined) {
      // 2xx without an image: the provider may have generated and billed it (DL-29) -> the submitter makes it `unknown`.
      throw tagMeta(
        kineError('submit_unconfirmed', 'The provider answered without an image', { scope: 'card', provider: BYTEPLUS_PROVIDER, at: this.now() }),
        { phase: 'after_send', status: res.status },
      );
    }
    const usage: Record<string, number> = {};
    for (const [k, v] of Object.entries(asObject(body?.['usage']) ?? {})) if (typeof v === 'number') usage[k] = v; // stored raw (DL-17)
    const format = typeof p['output_format'] === 'string' ? p['output_format'] : 'png';
    const mime = MIME[format] ?? 'image/png';
    return {
      kind: 'completed',
      result: {
        outputs: [url !== undefined ? { url, mime } : { b64: b64!, mime }],
        ...(url !== undefined ? { urlExpiresAt: this.now() + RESULT_URL_TTL_MS } : {}),
        ...(Object.keys(usage).length > 0 ? { usage } : {}),
      },
    };
  }

  async getStatus(): Promise<Map<string, ProviderStatus>> {
    return new Map(); // sync: the response holds the result, there is nothing to poll (07 §2)
  }

  extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
    if ('outputs' in s) return s;
    if (s.result === undefined) throw kineError('internal', `No result on a ${s.state} request`, { at: this.now() });
    return s.result;
  }
}

export function createSeedreamAdapter(manifest: ModelManifest, client: BytePlusClient, opts: SeedreamAdapterOptions = {}): SeedreamAdapter {
  return new SeedreamAdapter(manifest, client, opts);
}
