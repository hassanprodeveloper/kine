// GPT Image adapter (05 §2/§3/§7 OpenAI rows, 06 §2.1 OA-1..OA-3; docs/research/v18-openai-wire.md, 2026-12-05).
// Synchronous: `submit` blocks until `data[].b64_json` arrives. No refs -> `POST /images/generations`; refs -> `POST
// /images/edits` with JSON `images[{image_url: <data URL>}]` (1-16, OA-1). No seed (OA-2). `n` is always 1 (Q-V18-1).
import type { ModelManifest } from '@kine/schema';
import { kineError } from '../../errors';
import { tagMeta } from '../http';
import { evaluateRules } from '../rules';
import type { FormattedPrompt, GenerationRequest, ModelAdapter, PreflightIssue, ProviderPayload, ProviderResult, ProviderStatus, ResolvedRef } from '../types';
import { resolveParams } from '../byteplus/seedance';
import { OPENAI_SYNC_TIMEOUT_MS, type OpenAiClient } from './client';
import { OPENAI_PROVIDER } from './errors';

export const GENERATIONS_PATH = '/images/generations';
export const EDITS_PATH = '/images/edits';
/** `image_url` maxLength (research §2; 05 §7). */
export const MAX_DATA_URL_CHARS = 20_971_520;
/** OA-3 (research §1; 06 §2.1): custom `WxH` limits. */
const MIN_PIXELS = 655_360;
const MAX_PIXELS = 8_294_400;
const MAX_EDGE = 3840;
const EXPERIMENTAL_PIXELS = 2560 * 1440;
/** Params sent by `providerField`; the rest of the manifest params are not part of the V1 wire request. */
const SENT = ['size', 'quality', 'background', 'output_format', 'moderation'] as const;
const MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export type GptImageRequest = GenerationRequest & { prompt?: string };

const asObject = (v: unknown): Record<string, unknown> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** OA-3 at family level. `undefined` = fine; otherwise a block or warn issue. */
export function checkCustomSize(manifest: ModelManifest, size: unknown): PreflightIssue | undefined {
  if (typeof size !== 'string') return { ruleId: 'OA-3', severity: 'block', message: 'Size must be text' };
  if (manifest.capabilities.resolutions.includes(size)) return undefined;
  const block = (message: string): PreflightIssue => ({ ruleId: 'OA-3', severity: 'block', message });
  const m = /^(\d+)x(\d+)$/.exec(size);
  if (m === null) return block(`Size ${JSON.stringify(size.slice(0, 20))} is not ${manifest.capabilities.resolutions.join(', ')} or an exact WxH`);
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!(w > 0 && h > 0)) return block(`Size ${size} must be positive`);
  if (w % 16 !== 0 || h % 16 !== 0) return block(`Size ${size}: both edges must be multiples of 16`);
  if (w > MAX_EDGE || h > MAX_EDGE) return block(`Size ${size}: each edge must be at most ${MAX_EDGE}`);
  if (w / h < 1 / 3 || w / h > 3) return block(`Size ${size}: the aspect ratio must be between 1:3 and 3:1`);
  if (w * h < MIN_PIXELS || w * h > MAX_PIXELS) return block(`Size ${size}: the area must be ${MIN_PIXELS}-${MAX_PIXELS} pixels`);
  if (w * h > EXPERIMENTAL_PIXELS) return { ruleId: 'OA-3', severity: 'warn', message: `Size ${size} is above 2560x1440, which OpenAI marks experimental` };
  return undefined;
}

export interface GptImageAdapterOptions {
  now?: () => number;
}

export class GptImageAdapter implements ModelAdapter {
  readonly mode = 'sync' as const;
  private readonly now: () => number;

  constructor(
    readonly manifest: ModelManifest,
    private readonly client: OpenAiClient,
    opts: GptImageAdapterOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
  }

  validate(req: GptImageRequest): PreflightIssue[] {
    const { values, issues } = resolveParams(this.manifest, req.params);
    const out = [...issues];
    if (values['size'] !== undefined) {
      const s = checkCustomSize(this.manifest, values['size']);
      if (s !== undefined) out.push(s);
    }
    if (req.prompt !== undefined && req.prompt.trim() === '') out.push({ ruleId: 'PROMPT', severity: 'block', message: 'The prompt is empty' });
    else if (req.prompt !== undefined && req.prompt.length > this.manifest.capabilities.prompt.maxChars)
      out.push({ ruleId: 'PROMPT', severity: 'block', message: `The prompt is over ${this.manifest.capabilities.prompt.maxChars} characters` });
    out.push(...evaluateRules(this.manifest, { ...req, params: { ...req.params, ...values } }));
    return out;
  }

  formatPrompt(): FormattedPrompt {
    throw kineError('internal', 'GPT Image formatPrompt is not used: the caller builds the prompt', { at: this.now() });
  }

  buildPayload(req: GptImageRequest, refs: ResolvedRef[]): ProviderPayload {
    const fail = (message: string) => kineError('invalid_request', message, { scope: 'card', provider: OPENAI_PROVIDER, at: this.now() });
    const block = this.validate(req).find((i) => i.severity === 'block');
    if (block !== undefined) throw fail(block.message);
    if (req.prompt === undefined) throw fail('The prompt is missing');
    const { values } = resolveParams(this.manifest, req.params);
    const payload: ProviderPayload = { model: this.manifest.providerModelId, prompt: req.prompt };
    for (const p of this.manifest.params) if ((SENT as readonly string[]).includes(p.key)) payload[p.providerField] = values[p.key];
    payload['n'] = 1; // Q-V18-1: one image per take
    const images = refs.filter((r) => r.kind === 'image').map((r) => {
      if (r.url === undefined) throw fail(`${r.token} has no data`);
      if (r.url.length > MAX_DATA_URL_CHARS) throw fail(`${r.token} is too large to send`);
      return { image_url: r.url };
    });
    if (images.length > 0) payload['images'] = images; // OA-1: edits, 1-16 in ref order
    return payload;
  }

  async submit(p: ProviderPayload, o: { idemKey: string; signal: AbortSignal }): Promise<{ kind: 'completed'; result: ProviderResult }> {
    // No client-reference field exists, so `o.idemKey` is not sent. The call is never retried (DL-29).
    const path = p['images'] !== undefined ? EDITS_PATH : GENERATIONS_PATH;
    const res = await this.client.request('POST', path, { body: p, signal: o.signal, timeoutMs: OPENAI_SYNC_TIMEOUT_MS });
    const body = asObject(res.json);
    const data = body?.['data'];
    const format = typeof p['output_format'] === 'string' ? p['output_format'] : 'png';
    const mime = MIME[format] ?? 'image/png';
    const outputs = (Array.isArray(data) ? data : []).flatMap((d) => {
      const b64 = asObject(d)?.['b64_json'];
      return typeof b64 === 'string' && b64.length > 0 ? [{ b64, mime }] : [];
    });
    if (outputs.length === 0) {
      // 2xx without an image: it may have been billed (DL-29) -> the submitter makes it `unknown`.
      throw tagMeta(kineError('submit_unconfirmed', 'The provider answered without an image', { scope: 'card', provider: OPENAI_PROVIDER, at: this.now() }), {
        phase: 'after_send',
        status: res.status,
      });
    }
    const usage: Record<string, number> = {};
    for (const [k, v] of Object.entries(asObject(body?.['usage']) ?? {})) if (typeof v === 'number') usage[k] = v; // raw (DL-17)
    return { kind: 'completed', result: { outputs, ...(Object.keys(usage).length > 0 ? { usage } : {}) } };
  }

  async getStatus(): Promise<Map<string, ProviderStatus>> {
    return new Map(); // sync: nothing to poll (05 §3)
  }

  extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
    if ('outputs' in s) return s;
    if (s.result === undefined) throw kineError('internal', `No result on a ${s.state} request`, { at: this.now() });
    return s.result;
  }
}

export function createGptImageAdapter(manifest: ModelManifest, client: OpenAiClient, opts: GptImageAdapterOptions = {}): GptImageAdapter {
  return new GptImageAdapter(manifest, client, opts);
}
