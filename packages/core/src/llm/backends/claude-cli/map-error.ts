// Vendor outcome -> generic `llm_*` KineError (08 §6, P10-g, Q-1-98). Pure.
import type { KineError } from '@kine/schema';
import { KineErrorException, kineError } from '../../../errors';
import { LIMIT_RE } from './auth';
import { resultText, type ResultEvent } from './stream';

const SIGNED_OUT_MARKERS = ['Not logged in', 'authentication_failed', 'OAuth session expired'];
const CREDIT_MARKER = 'Credit balance is too low';
/** 08 C-6, recorded 2026-11-28 (`fixtures/stream/resume-retry.ndjson`): resume of an unknown session id. */
const NO_SESSION = 'No conversation found with session ID';
/**
 * Invalid-flag text on stderr before any result (08 §6 "Invalid flag"). The exact wording is UNVERIFIED (NOT
 * OBSERVED); this matches the usual CLI parser phrasing, so an unmatched failure falls through to `internal`.
 */
const INVALID_FLAG_RE = /unknown option|unrecognized (option|argument)|invalid (option|flag)/i;

/** Thrown by a resume turn whose session no longer exists: 08 §5 says fall back to a fresh run. */
export class SessionMissing extends Error {
  constructor() {
    super('claude session not found');
    this.name = 'SessionMissing';
  }
}

export interface RunOutcome {
  result?: ResultEvent | undefined;
  exitCode: number | null;
  signal: string | null;
  stderr: string;
  elapsedMs: number;
  timeoutMs: number;
  resume: boolean;
  now(): number;
}

const err = (o: RunOutcome, code: KineError['code'], message: string, retryable = false): KineError =>
  kineError(code, message, { scope: 'llm', retryable, at: o.now() }).kine;

/**
 * P10-g keying: the `result` event by type; markers first; else `is_error` or exit != 0 -> `llm_failed`
 * (retryable, text kept); exit 143 / our timer -> `llm_timeout`. Returns null for a clean run.
 * Markers are only read when the run failed, so a script that quotes "Not logged in" cannot pause the app.
 */
export function classifyRun(o: RunOutcome): KineError | null {
  const { result } = o;
  const failedRun = result === undefined || result.is_error === true || o.exitCode !== 0;
  if (result === undefined) {
    if (o.exitCode === 143 || o.signal === 'SIGTERM') return err(o, 'llm_timeout', 'The AI assistant took too long', true);
    if (o.signal !== null || o.exitCode === null) {
      // Killed without our SIGTERM: our own SIGKILL after the grace period (timer elapsed) or a real crash.
      if (o.elapsedMs >= o.timeoutMs) return err(o, 'llm_timeout', 'The AI assistant took too long', true);
      return err(o, 'internal', `The AI assistant stopped unexpectedly (${o.signal ?? 'killed'})`, true);
    }
    if (o.exitCode !== 0) {
      if (INVALID_FLAG_RE.test(o.stderr)) return err(o, 'llm_incompatible', o.stderr.trim().slice(0, 500));
      return err(o, 'internal', `The AI assistant stopped unexpectedly (exit ${o.exitCode}): ${o.stderr.trim().slice(0, 500)}`, true);
    }
    return err(o, 'internal', 'The AI assistant ended without a result', true);
  }
  if (!failedRun) return null;
  const text = resultText(result);
  if (o.resume && text.includes(NO_SESSION)) throw new SessionMissing();
  if (SIGNED_OUT_MARKERS.some((m) => text.includes(m))) return err(o, 'llm_signed_out', text);
  if (LIMIT_RE.test(text)) return err(o, 'llm_limit', text);
  if (text.includes(CREDIT_MARKER)) return err(o, 'llm_credit', text);
  return err(o, 'llm_failed', text || `claude exited with code ${String(o.exitCode)}`, true);
}

/** `LlmBackend.mapError`: KineErrors pass through; spawn failures get their cause; the rest is `llm_failed`. */
export function mapClaudeError(e: unknown, now: () => number): KineError {
  if (e instanceof KineErrorException) return e.kine;
  const message = e instanceof Error ? e.message : String(e);
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'ENOENT') return kineError('llm_not_installed', message, { scope: 'llm', at: now() }).kine;
  // Found but not runnable (permissions, not an executable, bad argument): the install is wrong, not missing.
  if (code === 'EACCES' || code === 'ENOEXEC' || code === 'EINVAL') return kineError('llm_incompatible', message.slice(0, 500), { scope: 'llm', at: now() }).kine;
  return kineError('llm_failed', message, { scope: 'llm', at: now() }).kine;
}
