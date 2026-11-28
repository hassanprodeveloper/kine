import { describe, expect, it } from 'vitest';
import { KineErrorException, kineError } from '../../../errors';
import { SessionMissing, classifyRun, mapClaudeError } from './map-error';

const now = (): number => 5;
const ok = { type: 'result' as const, subtype: 'success', is_error: false, result: 'done', structured_output: { a: 1 } };
const base = { stderr: '', exitCode: 0 as number | null, signal: null as string | null, elapsedMs: 10, timeoutMs: 1000, resume: false, now };

describe('classifyRun (P10-g, 08 §6)', () => {
  it('success: no error', () => {
    expect(classifyRun({ ...base, result: ok })).toBeNull();
  });
  it('a successful run whose text mentions a marker is still a success', () => {
    expect(classifyRun({ ...base, result: { ...ok, result: 'Not logged in' } })).toBeNull();
  });
  it.each([
    ['Not logged in · Please run /login'],
    ['authentication_failed'],
    ['OAuth session expired'],
  ])('signed out: %s (keyed on is_error, not subtype)', (text) => {
    const e = classifyRun({ ...base, exitCode: 1, result: { type: 'result' as const, subtype: 'success', is_error: true, result: text } });
    expect(e).toMatchObject({ code: 'llm_signed_out', retryable: false, scope: 'llm', at: 5 });
  });
  it('usage limit keeps the CLI text (reset time) as the message', () => {
    const text = "You've hit your session limit · resets 3pm";
    const e = classifyRun({ ...base, exitCode: 1, result: { type: 'result' as const, is_error: true, result: text } });
    expect(e).toMatchObject({ code: 'llm_limit', message: text });
  });
  it('credit', () => {
    expect(classifyRun({ ...base, exitCode: 1, result: { type: 'result' as const, is_error: true, result: 'Credit balance is too low' } })?.code).toBe('llm_credit');
  });
  it('error_* subtype reads errors[]; other failures are retryable llm_failed with the text kept', () => {
    const e = classifyRun({ ...base, exitCode: 1, result: { type: 'result' as const, subtype: 'error_max_turns', is_error: true, errors: ['too many turns'] } });
    expect(e).toMatchObject({ code: 'llm_failed', retryable: true });
    expect(e?.message).toContain('too many turns');
  });
  it('exit != 0 with a non-error result is llm_failed', () => {
    expect(classifyRun({ ...base, exitCode: 3, result: ok })?.code).toBe('llm_failed');
  });
  it('resuming an unknown session throws the SessionMissing signal (08 C-6)', () => {
    const r = { type: 'result' as const, subtype: 'error_during_execution', is_error: true, errors: ['No conversation found with session ID: abc'] };
    expect(() => classifyRun({ ...base, exitCode: 1, resume: true, result: r })).toThrow(SessionMissing);
    expect(classifyRun({ ...base, exitCode: 1, resume: false, result: r })?.code).toBe('llm_failed');
  });
  it('no result: exit 143 or SIGTERM = timeout', () => {
    expect(classifyRun({ ...base, exitCode: 143 })?.code).toBe('llm_timeout');
    expect(classifyRun({ ...base, exitCode: null, signal: 'SIGTERM' })).toMatchObject({ code: 'llm_timeout', retryable: true });
  });
  it('no result: SIGKILL after the timeout elapsed = timeout, before = crash', () => {
    expect(classifyRun({ ...base, exitCode: null, signal: 'SIGKILL', elapsedMs: 1000 })?.code).toBe('llm_timeout');
    expect(classifyRun({ ...base, exitCode: null, signal: 'SIGKILL', elapsedMs: 50 })?.code).toBe('internal');
  });
  it('no result: invalid flag text = llm_incompatible; other non-zero exit = internal (crash)', () => {
    expect(classifyRun({ ...base, exitCode: 1, stderr: "error: unknown option '--safe-mode'" })?.code).toBe('llm_incompatible');
    expect(classifyRun({ ...base, exitCode: 2, stderr: 'boom' })).toMatchObject({ code: 'internal' });
  });
  it('exit 0 without a result event is internal', () => {
    expect(classifyRun({ ...base })?.code).toBe('internal');
  });
});

describe('mapClaudeError', () => {
  it('passes KineErrors through', () => {
    const k = kineError('llm_limit', 'x').kine;
    expect(mapClaudeError(new KineErrorException(k), now)).toBe(k);
  });
  it('spawn errors: ENOENT = not installed; other coded = incompatible', () => {
    expect(mapClaudeError(Object.assign(new Error('spawn x ENOENT'), { code: 'ENOENT' }), now).code).toBe('llm_not_installed');
    expect(mapClaudeError(Object.assign(new Error('spawn x EACCES'), { code: 'EACCES' }), now).code).toBe('llm_incompatible');
  });
  it('EINVAL and ENOEXEC are incompatible; other spawn codes are llm_failed', () => {
    for (const code of ['EINVAL', 'ENOEXEC']) expect(mapClaudeError(Object.assign(new Error('x'), { code }), now).code).toBe('llm_incompatible');
    for (const code of ['EPERM', 'EMFILE', 'ENOMEM']) expect(mapClaudeError(Object.assign(new Error('x'), { code }), now).code).toBe('llm_failed');
  });
  it('caps llm_incompatible messages at 500 chars', () => {
    expect(mapClaudeError(Object.assign(new Error('x'.repeat(900)), { code: 'EACCES' }), now).message).toHaveLength(500);
    const e = classifyRun({ ...base, exitCode: 1, stderr: `error: unknown option ${'y'.repeat(900)}` });
    expect(e?.code).toBe('llm_incompatible');
    expect(e?.message.length).toBe(500);
  });
  it('anything else is llm_failed', () => {
    expect(mapClaudeError(new Error('weird'), now)).toMatchObject({ code: 'llm_failed', message: 'weird' });
  });
});
