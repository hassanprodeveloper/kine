// MiniMax V2 video adapter (05 §3, 06 §3.3 rules MM-1…MM-5, 07 §3; wire facts docs/research/v18-minimax-wire.md).
// One family for both models, parameterized by manifest. Refs travel as data URIs from `encodeRefs` (05 §7).
import type { ModelManifest, ShotCut, ShotSpec } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { formatShotPrompt, type ShotFormatContext } from '../../prompt/format';
import { resolveParams } from '../byteplus/seedance';
import { evaluateRules } from '../rules';
import type { FormattedPrompt, GenerationRequest, ModelAdapter, PreflightIssue, ProviderPayload, ProviderResult, ProviderStatus, ReconcileCandidate, RequestMode, ResolvedRef } from '../types';
import { MINIMAX_PROVIDER } from './errors';
import { extractResult, type MinimaxTasks } from './tasks';

/** `GenerationRequest` has no prompt or ref files yet; the tracker carries them here (same as the other adapters). */
export type MinimaxRequest = GenerationRequest & { prompt?: string; refFiles?: ResolvedRef[] };

const ROLE: Partial<Record<ResolvedRef['kind'], { type: 'image_url' | 'video_url' | 'audio_url'; role: string }>> = {
  first_frame: { type: 'image_url', role: 'first_frame' },
  last_frame: { type: 'image_url', role: 'last_frame' },
  image: { type: 'image_url', role: 'reference_image' },
  video: { type: 'video_url', role: 'reference_video' },
  audio: { type: 'audio_url', role: 'reference_audio' },
};
const isFrame = (r: ResolvedRef) => r.kind === 'first_frame' || r.kind === 'last_frame';

export interface MinimaxAdapterOptions {
  now?: () => number;
}

export class MinimaxAdapter implements ModelAdapter {
  readonly mode = 'async' as const;
  private readonly now: () => number;

  constructor(
    readonly manifest: ModelManifest,
    private readonly tasks: MinimaxTasks,
    opts: MinimaxAdapterOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
  }

  /** Frame mode wins over look refs (DL-34), as on Seedance: with a frame present only the frames are sent. */
  private effectiveRefs(refs: readonly ResolvedRef[]): ResolvedRef[] {
    return refs.some(isFrame) ? refs.filter(isFrame) : [...refs];
  }

  private modesOf(req: MinimaxRequest, refs: readonly ResolvedRef[]): RequestMode[] {
    if (req.modes.length > 0) return req.modes;
    const has = (k: ResolvedRef['kind']) => refs.some((r) => r.kind === k);
    if (has('first_frame') && has('last_frame')) return ['first_last'];
    if (has('first_frame') || has('last_frame')) return ['first_frame'];
    return refs.length > 0 ? ['references'] : [];
  }

  validate(req: MinimaxRequest): PreflightIssue[] {
    const refs = this.effectiveRefs(req.refFiles ?? []);
    const { values, issues } = resolveParams(this.manifest, req.params);
    const out = [...issues];
    const modes = this.modesOf(req, refs);
    // MM-3: exactly one non-empty text item, at most `prompt.maxChars` characters.
    if (req.prompt !== undefined) {
      const max = this.manifest.capabilities.prompt.maxChars;
      if (req.prompt.trim() === '') out.push({ ruleId: 'MM-3', severity: 'block', message: 'The prompt is empty' });
      else if (req.prompt.length > max) out.push({ ruleId: 'MM-3', severity: 'block', message: `The prompt is over ${max} characters` });
    }
    // MM-4: text-to-video needs a concrete ratio.
    const t2v = modes.length === 0 && req.refs.images + req.refs.videos + req.refs.audios === 0;
    if (t2v && values['ratio'] === 'adaptive') out.push({ ruleId: 'MM-4', severity: 'block', message: 'Text-to-video needs a concrete aspect ratio, not adaptive.' });
    // MM-1, MM-2, MM-5 are the manifest rules (mode mix, counts, adaptive for image-to-video).
    out.push(...evaluateRules(this.manifest, { ...req, modes, params: { ...req.params, ...values } }));
    return out;
  }

  formatPrompt(spec: ShotSpec, cuts: readonly ShotCut[], ctx: ShotFormatContext): FormattedPrompt {
    return formatShotPrompt(spec, cuts, ctx);
  }

  buildPayload(req: MinimaxRequest, refs0: ResolvedRef[]): ProviderPayload {
    const refs = this.effectiveRefs(refs0);
    const frameMode = refs.some(isFrame);
    const count = (k: ResolvedRef['kind']) => refs.filter((r) => r.kind === k).length;
    const eff: MinimaxRequest = {
      ...req,
      params: frameMode ? { ...req.params, ratio: 'adaptive' } : req.params, // MM-5: image-to-video is always adaptive
      refs: { images: count('image'), videos: count('video'), audios: count('audio') },
      refFiles: refs,
    };
    const block = this.validate(eff).find((i) => i.severity === 'block');
    if (block !== undefined) throw new KineErrorException(kineError('invalid_request', block.message, { scope: 'card', provider: MINIMAX_PROVIDER, at: this.now() }).kine);
    const { values } = resolveParams(this.manifest, eff.params);
    const content: unknown[] = [{ type: 'text', text: req.prompt }];
    for (const r of refs) {
      const shape = ROLE[r.kind];
      if (shape === undefined) continue;
      if (r.url === undefined) throw kineError('invalid_request', `${r.token} has no data`, { scope: 'card', provider: MINIMAX_PROVIDER, at: this.now() });
      content.push({ type: shape.type, [shape.type]: { url: r.url }, role: shape.role });
    }
    const payload: Record<string, unknown> = { model: this.manifest.providerModelId, content };
    for (const p of this.manifest.params) {
      const v = values[p.key];
      if (v === undefined) continue;
      const [head, tail] = p.providerField.split('.');
      if (tail === undefined) payload[head!] = v;
      else payload[head!] = { ...((payload[head!] as Record<string, unknown> | undefined) ?? {}), [tail]: v }; // `extra.prompt_expansion_mode` (Max only)
    }
    return payload;
  }

  async submit(p: ProviderPayload, o: { idemKey: string; signal: AbortSignal }): Promise<{ kind: 'accepted'; providerJobId: string }> {
    // MiniMax has no client-reference field (07 unknown submits), so `o.idemKey` is not sent.
    return { kind: 'accepted', providerJobId: await this.tasks.submitTask(p, { signal: o.signal }) };
  }

  async getStatus(ids: string[]): Promise<Map<string, ProviderStatus>> {
    if (ids.length === 0) return new Map();
    if (ids.length === 1) return new Map([[ids[0]!, await this.tasks.getStatus(ids[0]!)]]); // single GET: a 404 is fatal to the poller
    return this.tasks.getStatuses(ids);
  }

  listForReconcile(q: { model: string; since: number; until: number; idemKey: string }): Promise<ReconcileCandidate[]> {
    return this.tasks.listForReconcile({ model: this.manifest.providerModelId, since: q.since, until: q.until });
  }

  cancel(providerJobId: string): Promise<'cancelled' | 'not_cancellable'> {
    return this.tasks.cancel(providerJobId);
  }

  extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
    return extractResult(s);
  }
}

export function createMinimaxAdapter(manifest: ModelManifest, tasks: MinimaxTasks, opts: MinimaxAdapterOptions = {}): MinimaxAdapter {
  return new MinimaxAdapter(manifest, tasks, opts);
}
