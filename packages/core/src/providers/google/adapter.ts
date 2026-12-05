// Gemini image adapter (05 §1 Gemini row, 06 §2.3, V18-T03; wire facts docs/research/v18-gemini-wire.md).
// Synchronous `POST /models/{id}:generateContent` (owner decision 2026-12-01, P-3: no Interactions API). `submit` blocks
// until the image arrives and returns `completed`. Safety refusals arrive as HTTP 200 and map to `content_rejected`.
import type { ModelManifest } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { tagMeta } from '../http';
import { evaluateRules } from '../rules';
import type { FormattedPrompt, GenerationRequest, ModelAdapter, PreflightIssue, ProviderPayload, ProviderResult, ProviderStatus, ResolvedRef } from '../types';
import { resolveParams } from '../byteplus/seedance';
import { GOOGLE_SYNC_TIMEOUT_MS, type GeminiClient } from './client';
import { GOOGLE_PROVIDER, mapGeminiOutcome } from './errors';

/** GM-1 slot limits per model (06 §2.3). The role-to-slot mapping below is family code; the counts are per-model data. */
export interface GeminiSlots {
  object: number;
  character: number;
  style: number;
}
/** 3 Pro: <=6 object + <=5 character + <=3 style. */
export const GEMINI_PRO_SLOTS: GeminiSlots = { object: 6, character: 5, style: 3 };
/** 3.1 Flash and 2.1: <=10 object + <=4 character (no style slot). */
export const GEMINI_FLASH_SLOTS: GeminiSlots = { object: 10, character: 4, style: 0 };
/** GM-2: at most 14 reference images in total. */
export const GEMINI_MAX_REFS = 14;

/** Prompt text and the encoded refs ride on the request (the tracker's submitter builds it). */
export type GeminiRequest = GenerationRequest & { prompt?: string; refFiles?: ResolvedRef[] };

export interface GeminiAdapterOptions {
  now?: () => number;
  slots?: GeminiSlots;
}

type Slot = keyof GeminiSlots;
const slotOf = (r: ResolvedRef): Slot => (r.role === 'character' ? 'character' : r.role === 'style' ? 'style' : 'object');

const asObject = (v: unknown): Record<string, unknown> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let cur = target;
  for (const k of keys.slice(0, -1)) cur = (cur[k] = asObject(cur[k]) ?? {}) as Record<string, unknown>;
  cur[keys[keys.length - 1]!] = value;
}

/** `data:<mime>;base64,<data>` from `encodeRefs`. */
function inlineOf(r: ResolvedRef): { mimeType: string; data: string } | undefined {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(r.url ?? '');
  return m === null ? undefined : { mimeType: m[1]!, data: m[2]! };
}

export class GeminiImageAdapter implements ModelAdapter {
  readonly mode = 'sync' as const;
  private readonly now: () => number;
  private readonly slots: GeminiSlots | undefined;

  constructor(
    readonly manifest: ModelManifest,
    private readonly client: GeminiClient,
    opts: GeminiAdapterOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.slots = opts.slots;
  }

  validate(req: GeminiRequest): PreflightIssue[] {
    const { values, issues } = resolveParams(this.manifest, req.params);
    const out = [...issues];
    if (req.prompt !== undefined && req.prompt.trim() === '') out.push({ ruleId: 'PROMPT', severity: 'block', message: 'The prompt is empty' });
    out.push(...evaluateRules(this.manifest, { ...req, params: { ...req.params, ...values } }));
    const images = req.refs.images;
    if (images > GEMINI_MAX_REFS && !out.some((i) => i.ruleId === 'GM-2'))
      out.push({ ruleId: 'GM-2', severity: 'block', message: `Gemini accepts at most ${GEMINI_MAX_REFS} reference images in total.` });
    if (this.slots !== undefined && req.refFiles !== undefined) {
      const used: Record<Slot, number> = { object: 0, character: 0, style: 0 };
      for (const r of req.refFiles) if (r.kind === 'image') used[slotOf(r)]++;
      for (const s of ['object', 'character', 'style'] as const)
        if (used[s] > this.slots[s])
          out.push({ ruleId: 'GM-1', severity: 'block', message: `${this.manifest.displayName} accepts at most ${this.slots[s]} ${s} reference images (got ${used[s]}).` });
    }
    return out;
  }

  formatPrompt(): FormattedPrompt {
    throw kineError('internal', 'Gemini formatPrompt is not used: the request carries the finished prompt', { at: this.now() });
  }

  buildPayload(req: GeminiRequest, refs: ResolvedRef[]): ProviderPayload {
    const block = this.validate({ ...req, refFiles: req.refFiles ?? refs }).find((i) => i.severity === 'block');
    const fail = (message: string) => kineError('invalid_request', message, { scope: 'card', provider: GOOGLE_PROVIDER, at: this.now() });
    if (block !== undefined) throw fail(block.message);
    if (req.prompt === undefined) throw fail('The prompt is missing');
    const { values } = resolveParams(this.manifest, req.params);
    const parts: unknown[] = [{ text: req.prompt }];
    for (const r of refs) {
      if (r.kind !== 'image') continue;
      const inline = inlineOf(r);
      if (inline === undefined) throw fail(`${r.token} has no image data`);
      parts.push({ inlineData: inline });
    }
    const payload: ProviderPayload = { contents: [{ parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } };
    for (const p of this.manifest.params) if (values[p.key] !== undefined) setPath(payload, p.providerField, values[p.key]);
    return payload;
  }

  async submit(p: ProviderPayload, o: { idemKey: string; signal: AbortSignal }): Promise<{ kind: 'completed'; result: ProviderResult }> {
    // NO_IMAGE / IMAGE_OTHER: re-send once (05 §2, UNVERIFIED that it helps); a second one is a provider_error.
    for (let attempt = 1; ; attempt++) {
      const res = await this.client.request('POST', this.manifest.endpoint, { body: p, signal: o.signal, timeoutMs: GOOGLE_SYNC_TIMEOUT_MS });
      const body = asObject(res.json);
      const refusal = mapGeminiOutcome(body, 'after_send', this.now());
      const outputs = this.outputs(body);
      if (refusal !== null && refusal.code === 'content_rejected') throw tagMeta(new KineErrorException(refusal), { phase: 'after_send' as const, status: res.status });
      if (outputs.length === 0) {
        if (attempt < 2) continue;
        const err =
          refusal ?? kineError('provider_error', 'Gemini answered without an image', { retryable: true, scope: 'card', provider: GOOGLE_PROVIDER, at: this.now() }).kine;
        throw tagMeta(new KineErrorException(err), { phase: 'after_send' as const, status: res.status });
      }
      const usage: Record<string, number> = {};
      for (const [k, v] of Object.entries(asObject(body?.['usageMetadata']) ?? {})) if (typeof v === 'number') usage[k] = v; // raw (DL-17)
      return { kind: 'completed', result: { outputs, ...(Object.keys(usage).length > 0 ? { usage } : {}) } };
    }
  }

  private outputs(body: Record<string, unknown> | undefined): ProviderResult['outputs'] {
    const cands = body?.['candidates'];
    const content = Array.isArray(cands) ? asObject(asObject(cands[0])?.['content']) : undefined;
    const parts = Array.isArray(content?.['parts']) ? (content!['parts'] as unknown[]) : [];
    const out: ProviderResult['outputs'] = [];
    for (const part of parts) {
      const pt = asObject(part);
      if (pt === undefined || pt['thought'] === true) continue;
      const blob = asObject(pt['inlineData'] ?? pt['inline_data']);
      const b64 = str(blob?.['data']);
      if (b64 !== undefined) out.push({ b64, mime: str(blob?.['mimeType'] ?? blob?.['mime_type']) ?? 'image/png' });
    }
    return out;
  }

  async getStatus(): Promise<Map<string, ProviderStatus>> {
    return new Map(); // sync: no reconcile, no cancel
  }

  extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
    if ('outputs' in s) return s;
    if (s.result === undefined) throw kineError('internal', `No result on a ${s.state} request`, { at: this.now() });
    return s.result;
  }
}

export function createGeminiImageAdapter(manifest: ModelManifest, client: GeminiClient, opts: GeminiAdapterOptions = {}): GeminiImageAdapter {
  return new GeminiImageAdapter(manifest, client, opts);
}
