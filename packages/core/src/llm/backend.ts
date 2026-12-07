// LlmBackend contract (08 "Interface (spec, not code)"). Vendor-agnostic: no CLI flags or vendor names here.
import type * as z from 'zod';
import type {
  BackendStatus,
  KineError,
  LlmCapabilities,
  LlmRequest,
  LlmResult,
  LlmUsageLimits,
} from '@kine/schema';

export type LlmBackendId = 'claude-cli' | 'anthropic-api' | 'codex-cli' | 'openai-compatible' | 'local' | (string & {});

export interface LlmProgress {
  kind: string;
  [k: string]: unknown;
}

export interface LlmRunCtx {
  signal: AbortSignal;
  onProgress(p: LlmProgress): void;
  /** The backend started a child process: the runner records its pid so an orphan can be killed on next open (Q-1-103). */
  onPid?(pid: number): void;
  /** DL-81: the backend parsed a usage reading from the run; the owner persists and announces it. */
  onUsageLimits?(limits: LlmUsageLimits): void;
}

export interface LlmBackend {
  id: LlmBackendId;
  /** Shown in the UI; the only place vendor-specific copy is allowed. */
  displayName: string;
  auth: 'cli-login' | 'api-key' | 'none';
  /** Renders the backend's Settings form. */
  settingsSchema: z.ZodType;
  capabilities(): Promise<LlmCapabilities>;
  detect(): Promise<BackendStatus>;
  checkAuth(): Promise<BackendStatus>;
  test(): Promise<BackendStatus>;
  /** Start the vendor's own sign-in flow for the user (08 §2 "Signed out"). */
  openLogin(): Promise<void>;
  run(req: LlmRequest, ctx: LlmRunCtx): Promise<LlmResult>;
  /**
   * Implementation markers checked at registration (spec 18 §5 "Declared capabilities"): `resume` = `run()` honours
   * `LlmRequest.resume`; `images` = `run()` delivers image `attachments` to the model. `continue` marks `sessions`.
   */
  paths?: { resume?: boolean; images?: boolean };
  continue?(session: string, message: string, ctx: LlmRunCtx): Promise<LlmResult>;
  mapError(err: unknown): KineError;
}
