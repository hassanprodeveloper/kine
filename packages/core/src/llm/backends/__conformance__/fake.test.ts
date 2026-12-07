import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeBackend, fakeError } from '../fake';
import { CONFORMANCE_VALID_OUTPUT, runBackendConformance, type ConformanceScenario } from './suite';

/** FakeBackend scripts for each conformance scenario (the in-memory transport). */
const script = (backend: ReturnType<typeof createFakeBackend>, s: ConformanceScenario, session = true): void => {
  // A `session` fake reports the request's own session id; a `replay` one reports the scripted one.
  const valid = { kind: 'ok', output: CONFORMANCE_VALID_OUTPUT, ...(session ? { session: 'fake-session' } : {}) } as const;
  const invalid = { kind: 'ok', output: { firstLine: 42 }, ...(session ? { session: 'fake-session' } : {}) } as const;
  switch (s) {
    case 'ok': return backend.push(valid);
    case 'invalid-then-valid': return backend.push(invalid, valid);
    case 'invalid-twice': return backend.push(invalid, invalid);
    case 'signed-out': return backend.push({ kind: 'error', error: fakeError('llm_signed_out', 'Not logged in') });
    case 'limit': return backend.push({ kind: 'error', error: fakeError('llm_limit', "You've hit your session limit · resets 3pm") });
    case 'crash': return backend.push({ kind: 'crash' });
    case 'hang': return backend.push({ kind: 'hang' });
  }
};

runBackendConformance('fake', () => {
  const backend = createFakeBackend();
  const workingDir = mkdtempSync(join(tmpdir(), 'kine-conf-fake-'));
  return { backend, workingDir, arm: (s) => script(backend, s), cleanup: () => rmSync(workingDir, { recursive: true, force: true }) };
});

runBackendConformance('fake (contextMode session)', () => {
  const backend = createFakeBackend({ capabilities: { contextMode: 'session' } });
  const workingDir = mkdtempSync(join(tmpdir(), 'kine-conf-fake-'));
  return { backend, workingDir, arm: (s) => script(backend, s, false), cleanup: () => rmSync(workingDir, { recursive: true, force: true }) };
});

runBackendConformance('fake (no sessions: invalid retry is a fresh run)', () => {
  const backend = createFakeBackend({ capabilities: { sessions: false } });
  const workingDir = mkdtempSync(join(tmpdir(), 'kine-conf-fake-'));
  return { backend, workingDir, arm: (s) => script(backend, s), cleanup: () => rmSync(workingDir, { recursive: true, force: true }) };
});
