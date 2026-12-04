// Adapter contract types (05 §3). Contract for task 1.26; shapes not spelled out in 05 stay minimal.
import type { KineError, ModelManifest, ShotCut, ShotSpec } from '@kine/schema';
import type { ShotFormatContext } from '../prompt/format';

export type Mode = 'async' | 'sync';

/** Generation modes a request can be in (05 §4.3 `Cond.mode`). */
export type RequestMode = 'first_frame' | 'first_last' | 'references' | 'elements';

export interface PreflightIssue {
  ruleId: string;
  severity: 'block' | 'warn';
  message: string;
  /** Present for `set` rules: values the caller should apply to the request params. */
  set?: Record<string, unknown>;
}

export interface GenerationRequest {
  modelId: string;
  /** Modes present in the request (several present = a mode conflict, SE-1). */
  modes: RequestMode[];
  /** Param values keyed by `ParamSpec.key`. */
  params: Record<string, unknown>;
  /** Reference counts by kind. */
  refs: { images: number; videos: number; audios: number };
}

export interface ResolvedRef {
  kind: 'image' | 'video' | 'audio' | 'first_frame' | 'last_frame';
  /** Prompt token, e.g. "Image 1" (05 §6 step 2). */
  token: string;
  assetId?: string;
  url?: string;
  mime?: string;
  bytes?: number;
  durationSec?: number;
  /** The saved reference's `role` (e.g. `first_frame`, `character`); carried through planRefs and encodeRefs. */
  role?: string;
  /** Set by nothing yet; V18-T05 reads them (Q-V18-2). */
  elementId?: string;
  elementName?: string;
}

export type ProviderResult = {
  outputs: Array<{ url?: string; b64?: string; mime: string }>;
  urlExpiresAt?: number;
  lastFrameUrl?: string;
  usage?: Record<string, number>;
  seed?: number;
};

export type ProviderStatus = {
  state: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';
  raw: string;
  error?: KineError;
  result?: ProviderResult;
};

// Shapes owned by later tasks (ShotSpec 05 §5, formatter 05 §6, payload per provider adapter).
export type { ShotSpec };
export interface FormattedPrompt {
  prompt: string;
  negative?: string;
  refsOrdered: ResolvedRef[];
  truncatedFields: string[];
  chars: number;
}
export type ProviderPayload = Record<string, unknown>;
export interface ReconcileCandidate {
  providerJobId: string;
  createdAt?: number;
  [k: string]: unknown;
}

export interface ModelAdapter {
  readonly manifest: ModelManifest;
  readonly mode: Mode;
  validate(req: GenerationRequest): PreflightIssue[];
  formatPrompt(spec: ShotSpec, cuts: readonly ShotCut[], ctx: ShotFormatContext): FormattedPrompt;
  buildPayload(req: GenerationRequest, refs: ResolvedRef[]): ProviderPayload;
  submit(
    p: ProviderPayload,
    o: { idemKey: string; signal: AbortSignal },
  ): Promise<
    | { kind: 'accepted'; providerJobId: string; expiresAt?: number }
    | { kind: 'completed'; result: ProviderResult }
  >;
  getStatus(ids: string[]): Promise<Map<string, ProviderStatus>>;
  listForReconcile?(q: {
    model: string;
    since: number;
    until: number;
    idemKey: string;
  }): Promise<ReconcileCandidate[]>;
  cancel?(providerJobId: string): Promise<'cancelled' | 'not_cancellable'>;
  extractResult(s: ProviderStatus | ProviderResult): ProviderResult;
  finalizeFromDraft?(draft: { providerJobId: string }, o: { resolution: string }): ProviderPayload;
}
