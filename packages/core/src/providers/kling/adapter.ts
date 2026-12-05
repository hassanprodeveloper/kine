// Kling video adapter (V18-T05; 05 §3 async row, §6 `at_name`, §7 Kling transport, §9 PF-ID-2; 06 §3.2; wire facts: docs/research/v18-kling-wire.md).
// One family adapter for all six Kling manifests; every difference between models reads manifest data, never a model id.
// Body shapes: T2V has a top-level `prompt`; I2V and omni carry inputs as `contents[]` items (`{type, text|url|element_id, id?}`).
import type { ModelManifest, ShotCut, ShotSpec } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { formatShotPrompt, type ShotFormatContext } from '../../prompt/format';
import { evalCond, evaluateRules } from '../rules';
import { resolveParams } from '../byteplus/seedance';
import type {
  FormattedPrompt,
  GenerationRequest,
  ModelAdapter,
  PreflightIssue,
  ProviderPayload,
  ProviderResult,
  ProviderStatus,
  ReconcileCandidate,
  RequestMode,
  ResolvedRef,
} from '../types';
import { KLING_PROVIDER } from './errors';
import type { KlingTasks } from './tasks';

/** `GenerationRequest` carries counts only; the thin path adds the prompt, the resolved files and an optional negative text. */
export type KlingRequest = GenerationRequest & { prompt?: string; negative?: string; refFiles?: ResolvedRef[] };

export type KlingEndpointKind = 'text' | 'image' | 'omni';
const PREFIX: Record<KlingEndpointKind, string> = { text: '/text-to-video/', image: '/image-to-video/', omni: '/omni-video/' };

const invalid = (message: string, at: number): KineErrorException => kineError('invalid_request', message, { scope: 'card', provider: KLING_PROVIDER, at });
const isElement = (r: ResolvedRef): boolean => r.elementId !== undefined;

interface Classified {
  first?: ResolvedRef;
  last?: ResolvedRef;
  elements: ResolvedRef[];
  images: ResolvedRef[];
  videos: ResolvedRef[];
  audios: ResolvedRef[];
}

function classify(files: readonly ResolvedRef[]): Classified {
  const c: Classified = { elements: [], images: [], videos: [], audios: [] };
  for (const r of files) {
    if (r.kind === 'first_frame') c.first = r;
    else if (r.kind === 'last_frame') c.last = r;
    else if (r.kind === 'video') c.videos.push(r);
    else if (r.kind === 'audio') c.audios.push(r);
    else if (isElement(r)) c.elements.push(r);
    else c.images.push(r);
  }
  return c;
}

/** Endpoint selection (06 §3.2, Q-9-22). A model whose own endpoint is omni has no other path; one that takes no reference images or videos has no omni path (3.0). */
const omniCapable = (m: ModelManifest): boolean => m.endpoint.startsWith(PREFIX.omni) || m.capabilities.refs.images > 0 || m.capabilities.refs.videos > 0;

export function selectEndpoint(m: ModelManifest, c: Classified): KlingEndpointKind {
  if (m.endpoint.startsWith(PREFIX.omni)) return 'omni';
  const needsOmni = c.images.length > 0 || c.videos.length > 0 || (c.elements.length > 0 && omniCapable(m));
  if (needsOmni) return 'omni';
  if (c.first !== undefined || c.last !== undefined || c.elements.length > 0) return 'image';
  return 'text';
}

const setPath = (target: Record<string, unknown>, path: string, value: unknown): void => {
  const keys = path.split('.');
  let cur = target;
  for (const k of keys.slice(0, -1)) {
    const next = cur[k];
    if (typeof next === 'object' && next !== null) cur = next as Record<string, unknown>;
    else cur = cur[k] = {};
  }
  cur[keys[keys.length - 1]!] = value;
};

/** Raw base64 without a `data:` prefix (UNVERIFIED wire detail, A-V18-T05-2). */
const imageUrl = (u: string): string => {
  const m = /^data:[^;,]*;base64,(.*)$/s.exec(u);
  return m ? m[1]! : u;
};

export class KlingAdapter implements ModelAdapter {
  readonly mode = 'async' as const;

  constructor(
    readonly manifest: ModelManifest,
    private readonly tasks: KlingTasks,
    private readonly now: () => number = Date.now,
  ) {}

  private filesOf(req: KlingRequest): Classified {
    return classify(req.refFiles ?? []);
  }

  validate(req: KlingRequest): PreflightIssue[] {
    const m = this.manifest;
    const caps = m.capabilities;
    const out: PreflightIssue[] = [];
    const bad = (ruleId: string, message: string, severity: 'block' | 'warn' = 'block') => out.push({ ruleId, severity, message });
    const hasFiles = req.refFiles !== undefined;
    const c = this.filesOf(req);
    const { values, issues } = resolveParams(m, req.params);
    out.push(...issues);

    if (req.prompt !== undefined) {
      if (req.prompt.trim() === '') bad('PROMPT', 'The prompt is empty');
      else if (req.prompt.length > caps.prompt.maxChars) bad('KL-4', `The prompt is over ${caps.prompt.maxChars} characters`);
      else if (caps.prompt.recommendedChars !== undefined && req.prompt.length > caps.prompt.recommendedChars)
        bad('KL-4', `The prompt is over ${caps.prompt.recommendedChars} characters; shorter is safer`, 'warn');
    }

    const modes: RequestMode[] = [...req.modes];
    if (hasFiles) {
      const add = (x: RequestMode, on: boolean) => on && !modes.includes(x) && modes.push(x);
      add('first_frame', c.first !== undefined && c.last === undefined);
      add('first_last', c.first !== undefined && c.last !== undefined);
      add('elements', c.elements.length > 0);
      add('references', c.images.length > 0 || c.videos.length > 0);
    }
    const counts = hasFiles ? { images: c.images.length, videos: c.videos.length, audios: c.audios.length } : req.refs;
    out.push(...evaluateRules(m, { ...req, params: { ...req.params, ...values }, modes, refs: counts }));

    if (hasFiles) {
      if (c.last !== undefined && c.first === undefined && !caps.frames.lastOnly) bad('KL-1', 'A last frame needs a first frame; Kling cannot use a last frame alone.');
      if (c.audios.length > 0) bad('KL-AUDIO', 'Kling takes no reference audio.');
      const kind = selectEndpoint(m, c);
      if (kind === 'image' && c.first === undefined && c.elements.length > 0) bad('KL-8', 'Elements on this model need a first frame (image-to-video).');
      if (!omniCapable(m) && (c.images.length > 0 || c.videos.length > 0)) bad('KL-2', `${m.displayName} takes no reference images or videos; only frames${caps.refs.elements ? ' and elements' : ''}.`);
      if (c.elements.length > (caps.refs.elements ?? 0))
        bad(kind === 'image' ? 'KL-8' : 'KL-2', `${m.displayName} accepts at most ${caps.refs.elements ?? 0} elements here, got ${c.elements.length}.`);
      for (const v of c.videos) if (v.url === undefined || v.url.startsWith('data:')) bad('KL-VIDEO', `${v.token} needs a public URL; Kling takes no uploaded video.`);
    }
    if (caps.nativeAudio === 'none' && values['audio'] === 'native') bad('KL-6', `${m.displayName} has no native audio.`);
    return out;
  }

  formatPrompt(spec: ShotSpec, cuts: readonly ShotCut[], ctx: ShotFormatContext): FormattedPrompt {
    return formatShotPrompt(spec, cuts, ctx); // negatives are inline here (KL-7)
  }

  buildPayload(req: KlingRequest, refs: ResolvedRef[]): ProviderPayload {
    const m = this.manifest;
    const files: KlingRequest = { ...req, refFiles: req.refFiles ?? refs };
    const block = this.validate(files).find((i) => i.severity === 'block');
    if (block !== undefined) throw invalid(block.message, this.now());
    if (req.prompt === undefined) throw invalid('The prompt is missing', this.now());
    const c = classify(files.refFiles ?? []);
    const kind = selectEndpoint(m, c);
    const { values } = resolveParams(m, req.params);

    // Element handles: the prompt token becomes `@<elementName>` (05 §6 at_name); the item id is that name.
    let text = req.prompt;
    for (const e of c.elements) if (e.elementName !== undefined) text = text.split(e.token).join(`@${e.elementName}`);
    if (req.negative !== undefined && req.negative.trim() !== '' && !text.includes('Avoid:')) text = `${text}\nAvoid: ${req.negative.trim()}`; // KL-7

    const body: Record<string, unknown> = {};
    const unverifiedAudio = m.unverified.includes('params.audio');
    for (const p of m.params) {
      if (p.key === 'external_task_id') continue; // set by submitTask from the idem key
      if (p.showWhen !== undefined && !evalCond(p.showWhen, { ...req, params: values, modes: [], refs: { images: 0, videos: 0, audios: 0 } })) continue;
      const v = values[p.key];
      if (p.key === 'aspect_ratio' && kind === 'image') continue; // I2V has no aspect_ratio (research §2)
      if (p.key === 'audio' && unverifiedAudio && (kind !== 'omni' || v === 'off')) continue; // audio documented only on omni for these models
      setPath(body, p.providerField, v);
    }

    const path = `${PREFIX[kind]}${m.providerModelId}`;
    if (kind === 'text') return { path, body: { prompt: text, ...body } };

    const contents: unknown[] = [{ type: 'prompt', text }];
    const url = (r: ResolvedRef): string => {
      if (r.url === undefined) throw invalid(`${r.token} has no url`, this.now());
      return r.url;
    };
    if (c.first) contents.push({ type: 'first_frame', url: imageUrl(url(c.first)) });
    if (c.last) contents.push({ type: 'last_frame', url: imageUrl(url(c.last)) });
    for (const e of c.elements) contents.push({ type: 'element', element_id: e.elementId, ...(e.elementName !== undefined ? { id: e.elementName } : {}) });
    for (const r of c.images) contents.push({ type: 'refer_image', url: imageUrl(url(r)) });
    for (const r of c.videos) contents.push({ type: 'feature_video', url: url(r) });
    return { path, body: { contents, ...body } };
  }

  async submit(p: ProviderPayload, o: { idemKey: string; signal: AbortSignal }): Promise<{ kind: 'accepted'; providerJobId: string }> {
    const r = await this.tasks.submitTask(p['path'] as string, p['body'] as Record<string, unknown>, { idemKey: o.idemKey, signal: o.signal });
    return { kind: 'accepted', providerJobId: r.providerJobId };
  }

  getStatus(ids: string[]): Promise<Map<string, ProviderStatus>> {
    return this.tasks.getStatuses(ids);
  }

  async listForReconcile(q: { model: string; since: number; until: number; idemKey: string }): Promise<ReconcileCandidate[]> {
    const t = await this.tasks.findByExternalId(q.idemKey);
    return t === undefined ? [] : [{ providerJobId: t.id }];
  }

  extractResult(s: ProviderStatus | ProviderResult): ProviderResult {
    return this.tasks.extractResult(s);
  }
}

export function createKlingAdapter(manifest: ModelManifest, tasks: KlingTasks, now?: () => number): KlingAdapter {
  return new KlingAdapter(manifest, tasks, now);
}
