import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAppStep } from './app-step';
import { createFakeBackend, fakeError } from './backends/fake';
import { discoverSteps } from './steps/registry';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-appstep-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const step = discoverSteps().get('skills.triage');
const input = { purpose: 'p', skills: [{ id: 'a', name: 'a', description: 'd' }] };
const good = { results: [{ id: 'a', relevant: true, reason: 'fine' }] };
const bad = { results: [{ id: 'nope', relevant: true, reason: 'fine' }] };

describe('runAppStep', () => {
  it('builds one request and returns the validated output', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: good }] });
    const wd = join(dir, 'llm-app');
    const r = await runAppStep(step, input, { backend, model: 'haiku', workingDir: wd });
    expect(r).toEqual({ ok: true, output: good });
    const req = backend.calls[0]!.req!;
    expect(req).toMatchObject({ stepId: 'skills.triage', model: 'haiku', effort: 'low', attachments: [], workingDir: wd, maxTurns: 2, system: step.instructions });
    expect(req.user).toContain('<skills_data>');
    expect(existsSync(wd)).toBe(true);
  });

  it('passes effort only when the backend lists it', async () => {
    const backend = createFakeBackend({ capabilities: { effortLevels: [] }, script: [{ kind: 'ok', output: good }] });
    await runAppStep(step, input, { backend, workingDir: dir });
    expect(backend.calls[0]!.req).not.toHaveProperty('effort');
    expect(backend.calls[0]!.req).not.toHaveProperty('model');
  });

  it('retries once with fresh ids and the issues appended', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: bad }, { kind: 'ok', output: good }] });
    const r = await runAppStep(step, input, { backend, workingDir: dir });
    expect(r.ok).toBe(true);
    expect(backend.calls).toHaveLength(2);
    const [a, b] = backend.calls.map((c) => c.req!);
    expect(b!.user).toContain('Your previous output failed validation');
    expect(b!.user).toContain('unknown id');
    expect(b!.runId).not.toBe(a!.runId);
    expect(b!.sessionId).not.toBe(a!.sessionId);
  });

  it('two invalid outputs give ok: false', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: bad }, { kind: 'ok', output: { nope: 1 } }] });
    const r = await runAppStep(step, input, { backend, workingDir: dir });
    expect(r).toMatchObject({ ok: false, error: { code: 'llm_invalid_output' } });
    expect(backend.calls).toHaveLength(2);
  });

  it('maps a backend error', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'error', error: fakeError('llm_signed_out') }] });
    expect(await runAppStep(step, input, { backend, workingDir: dir })).toMatchObject({ ok: false, error: { code: 'llm_signed_out' } });
  });

  it('throws invalid_request for a non-app step and touches no database', async () => {
    const backend = createFakeBackend();
    await expect(runAppStep(discoverSteps().get('scene.plan'), {}, { backend, workingDir: dir })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(backend.calls).toHaveLength(0);
  });
});
