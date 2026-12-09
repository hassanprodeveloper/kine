// Backend conformance suite (14 §5, 08 "Rules that keep it pluggable"): the same scenarios for every LlmBackend,
// against a fake transport (fake CLI, fake HTTP, in-memory script). A new backend is mergeable only when it passes.
// Vendor-free: a harness arms scenarios, the suite never names a vendor.
import * as z from 'zod';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LlmCapabilitiesSchema, type LlmRequest, type LlmResult } from '@kine/schema';
import { checkCapabilities } from '../../registry';
import type { LlmBackend, LlmProgress, LlmRunCtx } from '../../backend';

/** What the fake transport does on the next `run`/`continue` calls. */
export type ConformanceScenario =
  /** One valid `{firstLine}` object. */
  | 'ok'
  /** `run` returns an invalid object; the follow-up (continue, or a second run) returns a valid one. */
  | 'invalid-then-valid'
  /** Every call returns an invalid object. */
  | 'invalid-twice'
  | 'signed-out'
  | 'limit'
  /** The process/transport dies without a result. */
  | 'crash'
  /** Never answers; ends only when the signal aborts. */
  | 'hang';

export interface ConformanceHarness {
  backend: LlmBackend;
  /** Arms the transport for the next calls. */
  arm(scenario: ConformanceScenario): void | Promise<void>;
  /** The project folder requests run in. */
  workingDir: string;
  cleanup?(): void | Promise<void>;
}

/** Step id and schema every harness fixture is keyed on (the JSON Schema `title`, Q-1-49). */
export const CONFORMANCE_STEP = 'conformance';
export const conformanceSchema = z.object({ firstLine: z.string() }).meta({ title: CONFORMANCE_STEP });
export const CONFORMANCE_VALID_OUTPUT = { firstLine: 'kine-spike-notes-first-line-7f3a' };

/** A second step's schema with the same title, so one fixture serves both turns of a resumed session. */
const otherSchema = { ...(z.toJSONSchema(conformanceSchema, { target: 'draft-7' }) as Record<string, unknown>), description: 'turn two' };

const requestOf = (workingDir: string, over: Partial<LlmRequest> = {}): LlmRequest => ({
  stepId: CONFORMANCE_STEP,
  runId: 'run-conformance',
  sessionId: randomUUID(),
  system: 'You are a conformance probe.',
  user: 'Return the first line.',
  attachments: [],
  outputSchema: z.toJSONSchema(conformanceSchema, { target: 'draft-7' }) as Record<string, unknown>,
  workingDir,
  timeoutMs: 20_000,
  maxTurns: 3,
  ...over,
});

const ctxOf = (signal: AbortSignal = new AbortController().signal): LlmRunCtx & { progress: LlmProgress[] } => {
  const progress: LlmProgress[] = [];
  return { signal, onProgress: (p) => void progress.push(p), progress };
};

const valid = (r: LlmResult): boolean => conformanceSchema.safeParse(r.output).success;

export function runBackendConformance(name: string, make: () => ConformanceHarness | Promise<ConformanceHarness>): void {
  describe(`backend conformance: ${name}`, () => {
    const withHarness = async (fn: (h: ConformanceHarness) => Promise<void>): Promise<void> => {
      const h = await make();
      try {
        await fn(h);
      } finally {
        await h.cleanup?.();
      }
    };
    const rejection = async (h: ConformanceHarness, p: Promise<unknown>) => {
      const e: unknown = await p.then(
        () => undefined,
        (x: unknown) => x ?? new Error('nullish rejection'),
      );
      expect(e, 'the call must reject').toBeDefined();
      return h.backend.mapError(e);
    };

    it('declares valid capabilities and settings', async () => {
      await withHarness(async ({ backend }) => {
        expect(LlmCapabilitiesSchema.safeParse(await backend.capabilities()).success).toBe(true);
        expect(backend.id.length).toBeGreaterThan(0);
        expect(backend.settingsSchema).toBeDefined();
      });
    });

    it('passes the registration check', async () => {
      await withHarness(async ({ backend }) => {
        await expect(checkCapabilities(backend)).resolves.toBeUndefined();
      });
    });

    it('replay: each run stands alone (every backend serves the mode warm mode falls back to)', async () => {
      await withHarness(async (h) => {
        await h.arm('ok');
        const first = await h.backend.run(requestOf(h.workingDir, { sessionId: randomUUID() }), ctxOf());
        expect(valid(first)).toBe(true);
        await h.arm('ok');
        const second = await h.backend.run(requestOf(h.workingDir, { sessionId: randomUUID(), outputSchema: otherSchema }), ctxOf());
        expect(valid(second)).toBe(true);
      });
    });

    it('success: structured output that the step schema accepts', async () => {
      await withHarness(async (h) => {
        await h.arm('ok');
        const r = await h.backend.run(requestOf(h.workingDir), ctxOf());
        expect(valid(r)).toBe(true);
        expect(r.output).toEqual(CONFORMANCE_VALID_OUTPUT);
        expect(r.backendVersion.length).toBeGreaterThan(0);
      });
    });

    it('invalid then valid: one retry via continue (sessions) or a fresh run (no sessions)', async () => {
      await withHarness(async (h) => {
        await h.arm('invalid-then-valid');
        const caps = await h.backend.capabilities();
        const first = await h.backend.run(requestOf(h.workingDir), ctxOf());
        expect(valid(first), 'first output is invalid').toBe(false);
        const message = 'Your previous output failed validation: firstLine: expected string; return the corrected object';
        let second: LlmResult;
        if (caps.sessions && h.backend.continue !== undefined) {
          expect(first.session, 'a session backend returns the session id').toBeTruthy();
          second = await h.backend.continue(first.session!, message, ctxOf());
        } else {
          second = await h.backend.run(requestOf(h.workingDir, { sessionId: randomUUID(), user: `Return the first line.\n\n${message}` }), ctxOf());
        }
        expect(valid(second)).toBe(true);
      });
    });

    it('invalid twice: both outputs are returned for the runner to fail on', async () => {
      await withHarness(async (h) => {
        await h.arm('invalid-twice');
        const caps = await h.backend.capabilities();
        const first = await h.backend.run(requestOf(h.workingDir), ctxOf());
        expect(valid(first)).toBe(false);
        const second =
          caps.sessions && h.backend.continue !== undefined && first.session !== undefined
            ? await h.backend.continue(first.session, 'fix it', ctxOf())
            : await h.backend.run(requestOf(h.workingDir, { sessionId: randomUUID() }), ctxOf());
        expect(valid(second)).toBe(false);
      });
    });

    it('auth missing: llm_signed_out', async () => {
      await withHarness(async (h) => {
        await h.arm('signed-out');
        const e = await rejection(h, h.backend.run(requestOf(h.workingDir), ctxOf()));
        expect(e).toMatchObject({ code: 'llm_signed_out', scope: 'llm' });
      });
    });

    it('usage limit: llm_limit keeping the reset text', async () => {
      await withHarness(async (h) => {
        await h.arm('limit');
        const e = await rejection(h, h.backend.run(requestOf(h.workingDir), ctxOf()));
        expect(e.code).toBe('llm_limit');
        expect(e.message).toMatch(/limit/i);
      });
    });

    it('crash: a generic internal error (the run ends interrupted, never auto-retried)', async () => {
      await withHarness(async (h) => {
        await h.arm('crash');
        const e = await rejection(h, h.backend.run(requestOf(h.workingDir), ctxOf()));
        expect(e.code).toBe('internal');
      });
    });

    it('cancel and timeout: aborting the signal stops a hung call with a generic code', async () => {
      await withHarness(async (h) => {
        await h.arm('hang');
        const ac = new AbortController();
        const p = h.backend.run(requestOf(h.workingDir), ctxOf(ac.signal));
        setTimeout(() => ac.abort(), 300);
        const e = await rejection(h, p);
        // The runner's step timer aborts the same signal and decides timeout vs cancel; the backend stays generic.
        expect(['internal', 'llm_timeout']).toContain(e.code);
      });
    });

    it('an already aborted signal rejects without hanging', async () => {
      await withHarness(async (h) => {
        await h.arm('hang');
        const ac = new AbortController();
        ac.abort();
        const e = await rejection(h, h.backend.run(requestOf(h.workingDir), ctxOf(ac.signal)));
        expect(['internal', 'llm_timeout']).toContain(e.code);
      });
    });

    it('declares a context mode; a session backend continues a session with another schema, and rejects an unknown one', async () => {
      await withHarness(async (h) => {
        const caps = await h.backend.capabilities();
        expect(['session', 'replay']).toContain(caps.contextMode);
        if (caps.contextMode !== 'session') return;
        await h.arm('ok');
        const sessionId = randomUUID();
        const first = await h.backend.run(requestOf(h.workingDir, { sessionId }), ctxOf());
        expect(first.session).toBe(sessionId);
        await h.arm('ok');
        const second = await h.backend.run(requestOf(h.workingDir, { resume: sessionId, outputSchema: otherSchema, user: 'Again.' }), ctxOf());
        expect(valid(second)).toBe(true);
        expect(second.session).toBe(sessionId);
        await h.arm('ok');
        const e = await rejection(h, h.backend.run(requestOf(h.workingDir, { resume: randomUUID() }), ctxOf()));
        expect(e).toMatchObject({ code: 'llm_failed', providerCode: 'session_missing' });
      });
    });

    it('capability matching inputs: vision and file access are declared booleans/enums', async () => {
      // The runner rejects a `requires.vision` step with `llm_capability_missing` when `vision` is false (runner.test.ts).
      await withHarness(async ({ backend }) => {
        const caps = await backend.capabilities();
        expect(typeof caps.vision).toBe('boolean');
        expect(['tool-read', 'inline-only']).toContain(caps.fileAccess);
        expect(typeof caps.sessions).toBe('boolean');
        expect(backend.continue !== undefined).toBe(caps.sessions);
      });
    });
  });
}
