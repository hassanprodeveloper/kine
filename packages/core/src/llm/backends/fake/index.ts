// FakeBackend (14 §5): in-memory, scripted results; the step runner is tested against it so steps never depend on a
// real backend. Vendor-free: this folder is exempt from `llm-vendor-only-in-backends` (Q-1-45).
import * as z from 'zod';
import { BackendStatusSchema, type BackendStatus, type KineError, type LlmCapabilities, type LlmRequest, type LlmResult } from '@kine/schema';
import { KineErrorException, kineError } from '../../../errors';
import type { LlmBackend, LlmProgress, LlmRunCtx } from '../../backend';

export const FAKE_BACKEND_ID = 'fake';
export const FAKE_VERSION = 'fake-1.0.0';

export const FAKE_CAPABILITIES: LlmCapabilities = {
  structuredOutput: 'native-schema',
  vision: true,
  fileAccess: 'tool-read',
  sessions: true,
  streaming: true,
  effortLevels: ['low', 'medium', 'high'],
  models: 'free-text',
  usage: 'none',
  contextMode: 'replay',
};

/** One scripted outcome of `run` / `continue` (consumed in call order). */
export type FakeStep =
  | {
      kind: 'ok';
      output: unknown;
      session?: string;
      text?: string;
      costEstimateUsd?: number;
      model?: string;
      /** Emitted through `ctx.onProgress` before resolving. */
      progress?: LlmProgress[];
      /** Held until this settles (lets a test keep a call "running"). */
      wait?: Promise<unknown>;
    }
  /** Rejects with a coded error (what a real backend's `mapError` would produce). */
  | { kind: 'error'; error: KineError; /** Held until this settles before rejecting. */ wait?: Promise<unknown> }
  /** Rejects with a plain `Error`, like a process that died without a result. */
  | { kind: 'crash'; message?: string }
  /** Never settles on its own; rejects when `ctx.signal` aborts (cancel, timeout). */
  | { kind: 'hang' };

export interface FakeCall {
  method: 'run' | 'continue';
  /** `run` only. */
  req?: LlmRequest;
  /** `continue` only. */
  session?: string;
  message?: string;
}

export interface FakeBackendOptions {
  id?: string;
  capabilities?: Partial<LlmCapabilities>;
  script?: FakeStep[];
}

export interface FakeBackend extends LlmBackend {
  /** Appends outcomes to the script. */
  push(...steps: FakeStep[]): void;
  readonly calls: FakeCall[];
  /** Calls running right now (for concurrency assertions) and the highest value seen. */
  readonly active: number;
  readonly maxActive: number;
}

export const fakeError = (code: KineError['code'], message: string = code, extra: Partial<KineError> = {}): KineError => ({
  code,
  message,
  retryable: false,
  scope: 'llm',
  at: 0,
  ...extra,
});

export function createFakeBackend(opts: FakeBackendOptions = {}): FakeBackend {
  const id = opts.id ?? FAKE_BACKEND_ID;
  const caps: LlmCapabilities = { ...FAKE_CAPABILITIES, ...opts.capabilities };
  const script: FakeStep[] = [...(opts.script ?? [])];
  const calls: FakeCall[] = [];
  /** Sessions this backend started (a `resume` of any other id rejects, like the real CLI). */
  const started = new Set<string>();
  let active = 0;
  let maxActive = 0;

  const status = (): BackendStatus =>
    BackendStatusSchema.parse({ backend: id, status: 'installed', version: FAKE_VERSION, path: null, source: null, elapsedMs: 0, auth: 'not_required' });

  async function play(ctx: LlmRunCtx): Promise<LlmResult> {
    const step = script.shift();
    if (step === undefined) throw kineError('internal', 'FakeBackend script exhausted', { scope: 'llm' });
    active++;
    maxActive = Math.max(maxActive, active);
    try {
      switch (step.kind) {
        case 'ok': {
          for (const p of step.progress ?? []) ctx.onProgress(p);
          if (step.wait !== undefined) await step.wait;
          const r: LlmResult = { output: step.output, backendVersion: FAKE_VERSION };
          if (step.text !== undefined) r.text = step.text;
          if (step.session !== undefined) r.session = step.session;
          if (step.costEstimateUsd !== undefined) r.costEstimateUsd = step.costEstimateUsd;
          if (step.model !== undefined) r.model = step.model;
          return r;
        }
        case 'error':
          if (step.wait !== undefined) await step.wait;
          throw new KineErrorException(step.error);
        case 'crash':
          throw new Error(step.message ?? 'fake backend process crashed');
        case 'hang':
          return await new Promise<LlmResult>((_, reject) => {
            const abort = (): void => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
            if (ctx.signal.aborted) abort();
            else ctx.signal.addEventListener('abort', abort, { once: true });
          });
      }
    } finally {
      active--;
    }
  }

  const backend: FakeBackend = {
    id,
    displayName: 'Fake backend',
    auth: 'none',
    settingsSchema: z.object({}),
    capabilities: () => Promise.resolve(caps),
    paths: { resume: true, images: true },
    detect: () => Promise.resolve(status()),
    checkAuth: () => Promise.resolve(status()),
    test: () => Promise.resolve(status()),
    openLogin: () => Promise.resolve(),
    async run(req, ctx) {
      calls.push({ method: 'run', req });
      if (req.resume !== undefined && !started.has(req.resume)) {
        throw new KineErrorException(fakeError('llm_failed', 'The film session was not found', { providerCode: 'session_missing', retryable: true }));
      }
      const r = await play(ctx);
      // A `session` backend reports the session it ran in; a `replay` one only what the script says (as before).
      const session = req.resume ?? (caps.contextMode === 'session' ? req.sessionId : r.session);
      if (session !== undefined) started.add(session);
      return session === undefined ? r : { ...r, session };
    },
    mapError(err) {
      if (err instanceof KineErrorException) return err.kine;
      return { code: 'internal', message: err instanceof Error ? err.message : String(err), retryable: false, scope: 'llm', at: Date.now() };
    },
    push: (...steps) => void script.push(...steps),
    calls,
    get active() {
      return active;
    },
    get maxActive() {
      return maxActive;
    },
  };
  if (caps.sessions) {
    backend.continue = (session, message, ctx) => {
      calls.push({ method: 'continue', session, message });
      return play(ctx);
    };
  }
  return backend;
}
