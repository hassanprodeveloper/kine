import { describe, expect, it } from 'vitest';
import type { LlmRequest } from '@kine/schema';
import { createFakeBackend, fakeError } from './index';

const req = { stepId: 's', runId: 'r', sessionId: 'x', system: '', user: 'u', attachments: [], outputSchema: {}, workingDir: '/', timeoutMs: 1 } satisfies LlmRequest;
const ctxOf = (signal = new AbortController().signal, progress: unknown[] = []) => ({ signal, onProgress: (p: unknown) => void progress.push(p) }) as Parameters<ReturnType<typeof createFakeBackend>['run']>[1];

describe('FakeBackend', () => {
  it('plays scripted results in order and records calls', async () => {
    const b = createFakeBackend({ script: [{ kind: 'ok', output: { a: 1 }, session: 's1', costEstimateUsd: 0.5, progress: [{ kind: 'event', phase: 'thinking' }] }] });
    const seen: unknown[] = [];
    const r = await b.run(req, ctxOf(undefined, seen));
    expect(r).toMatchObject({ output: { a: 1 }, session: 's1', costEstimateUsd: 0.5, backendVersion: 'fake-1.0.0' });
    expect(seen).toEqual([{ kind: 'event', phase: 'thinking' }]);
    b.push({ kind: 'ok', output: 2 });
    await b.continue?.('s1', 'fix it', ctxOf());
    expect(b.calls.map((c) => c.method)).toEqual(['run', 'continue']);
    expect(b.calls[1]).toMatchObject({ session: 's1', message: 'fix it' });
  });

  it('rejects with coded, crash and abort outcomes; mapError maps them', async () => {
    const b = createFakeBackend({ script: [{ kind: 'error', error: fakeError('llm_signed_out') }, { kind: 'crash', message: 'boom' }, { kind: 'hang' }] });
    await expect(b.run(req, ctxOf()).catch((e) => b.mapError(e))).resolves.toMatchObject({ code: 'llm_signed_out' });
    await expect(b.run(req, ctxOf()).catch((e) => b.mapError(e))).resolves.toMatchObject({ code: 'internal', message: 'boom' });
    const ac = new AbortController();
    const p = b.run(req, ctxOf(ac.signal)).catch((e: Error) => e.name);
    ac.abort();
    await expect(p).resolves.toBe('AbortError');
  });

  it('exposes continue only when sessions are supported, and fails loudly on an exhausted script', async () => {
    expect(createFakeBackend({ capabilities: { sessions: false } }).continue).toBeUndefined();
    await expect(createFakeBackend().run(req, ctxOf())).rejects.toThrow('script exhausted');
  });
});
