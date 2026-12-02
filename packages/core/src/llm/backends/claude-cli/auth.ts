// Auth check and Test ping for claude-cli (08 §2, §3, §6). Reads only stdout/exit codes; never opens
// credential, session or keychain files. Every spawn uses the same computed env (08 §3 "Same env everywhere").
import {
  LLM_AUTH_METHODS,
  type BackendStatus,
  type ErrorCode,
  type KineError,
  type LlmUsageLimits,
} from '@kine/schema';
import { kineError } from '../../../errors';
import type { ProcessRunner, SpawnResult } from '../../../host/ports';
import { spawnTarget } from './spawn-target';
import { parseUsageLimits } from './stream';
import { BACKEND_ID } from './detect';

export interface ClaudeRunDeps {
  runner: ProcessRunner;
  platform: NodeJS.Platform;
  /** Absolute path of the claude binary found by detect. */
  path: string;
  /** Result of `childEnv()`: replaces the whole child environment. */
  env: Record<string, string>;
  /** Test builds only: node binary that runs a `.mjs`/`.js` claude stand-in (Q-1-113). */
  scriptHost?: string;
  now(): number;
  /** DL-81: a usage reading seen in the Test ping's stream. */
  onUsageLimits?(limits: LlmUsageLimits): void;
}

const AUTH_TIMEOUT_MS = 15_000;
const PING_TIMEOUT_MS = 60_000;

export const PING_MESSAGE = 'Reply with OK';
/** 08 §2 / Q-1-53: constant args only (`--tools ""` is an empty arg; see the .cmd note in testClaude). */
export const PING_ARGS = [
  '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--tools', '', '--max-turns', '1',
] as const;
export const API_KEY_MESSAGE = 'Claude CLI is using an API key, not your subscription login';

/** 08 §6 usage-limit text (UNVERIFIED, NOT OBSERVED). */
export const LIMIT_RE = /You've hit your (session|weekly|Opus|Sonnet) limit · resets (.+)/;
const SIGNED_OUT_MARKERS = ['Not logged in', 'authentication_failed', 'OAuth session expired'];
const CREDIT_MARKER = 'Credit balance is too low';

const failed = (d: ClaudeRunDeps, code: ErrorCode, message: string, retryable = false): KineError =>
  kineError(code, message, { scope: 'llm', retryable, at: d.now() }).kine;

async function run(
  d: ClaudeRunDeps,
  args: readonly string[],
  opts: { stdin?: string; timeoutMs: number },
): Promise<{ ok: true; r: SpawnResult } | { ok: false; message: string }> {
  try {
    const t = spawnTarget(d.platform, d.path, [...args], d.scriptHost);
    const r = await d.runner.spawn(t.file, t.args, {
      env: t.env ? { ...d.env, ...t.env } : d.env,
      timeoutMs: opts.timeoutMs,
      ...(opts.stdin !== undefined ? { stdin: opts.stdin } : {}),
      ...(t.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
    });
    return { ok: true, r };
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: typeof code === 'string' && !msg.includes(code) ? `${code}: ${msg}` : msg };
  }
}

const usable = (b: BackendStatus): boolean => b.status === 'installed';

export async function checkClaudeAuth(d: ClaudeRunDeps, base: BackendStatus): Promise<BackendStatus> {
  if (!usable(base)) return base;
  const out = await run(d, ['auth', 'status'], { timeoutMs: AUTH_TIMEOUT_MS });
  if (!out.ok) return { ...base, error: failed(d, 'llm_failed', `Could not run claude auth status: ${out.message}`, true) };
  const { r } = out;
  if (r.code !== 0 && r.code !== 1) {
    const how = r.code === null ? 'timed out' : `exit ${r.code}`;
    return { ...base, error: failed(d, 'llm_failed', `claude auth status failed (${how}): ${r.stderr.trim() || r.stdout.trim()}`, true) };
  }
  let json: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(r.stdout);
    if (parsed && typeof parsed === 'object') json = parsed as Record<string, unknown>;
  } catch {
    // exit code decides (08 §2); stdout is optional detail
  }
  const method = (LLM_AUTH_METHODS as readonly unknown[]).includes(json.authMethod)
    ? (json.authMethod as (typeof LLM_AUTH_METHODS)[number])
    : null;
  const expires = json.loginExpiresAt;
  const next: BackendStatus = { ...base, auth: r.code === 0 ? 'signed_in' : 'signed_out', authMethod: method };
  if (typeof expires === 'string' || typeof expires === 'number' || expires === null) next.loginExpiresAt = expires;
  return next;
}

/**
 * Best effort: the reset time format is UNVERIFIED (08 §6). Reads `<H>[:MM](am|pm)` as the next local
 * occurrence after `now`; anything else gives null (the node stays paused until Recheck).
 */
export function parseResetAt(text: string, now: number): number | null {
  const m = LIMIT_RE.exec(text);
  const t = m?.[2] ? /(\d{1,2})(?::(\d{2}))?\s?(am|pm)\b/i.exec(m[2]) : null;
  if (!t) return null;
  let h = Number(t[1]) % 12;
  if (t[3]!.toLowerCase() === 'pm') h += 12;
  const at = new Date(now);
  at.setHours(h, Number(t[2] ?? 0), 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}

interface PingEvents {
  apiKeySource: string | undefined;
  result: Record<string, unknown> | undefined;
  limits: LlmUsageLimits | null;
}

function readEvents(stdout: string, now: number): PingEvents {
  const out: PingEvents = { apiKeySource: undefined, result: undefined, limits: null };
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let ev: unknown;
    try {
      ev = JSON.parse(line);
    } catch {
      continue; // non-JSON lines are log noise (08 §5)
    }
    if (!ev || typeof ev !== 'object') continue;
    const e = ev as Record<string, unknown>;
    if (e.type === 'system' && e.subtype === 'init' && typeof e.apiKeySource === 'string') out.apiKeySource = e.apiKeySource;
    out.limits = parseUsageLimits(e, BACKEND_ID, now) ?? out.limits;
    if (e.type === 'result') out.result = e; // by type, never by position or subtype (P10-g)
  }
  return out;
}

/** P10-g (3): `result` on the success arm, `errors[]` joined on `error_*` subtypes. */
function resultText(result: Record<string, unknown> | undefined): string {
  if (!result) return '';
  if (typeof result.result === 'string') return result.result;
  if (Array.isArray(result.errors)) return result.errors.filter((x): x is string => typeof x === 'string').join('\n');
  return '';
}

/** The Test ping (08 §2, Q-1-53). Only on explicit user action; costs a few tokens of the user's plan. */
export async function testClaude(d: ClaudeRunDeps, base: BackendStatus): Promise<BackendStatus> {
  if (!usable(base)) return base;
  const stdin = `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: PING_MESSAGE }] }, parent_tool_use_id: null })}\n`;
  const out = await run(d, PING_ARGS, { stdin, timeoutMs: PING_TIMEOUT_MS });
  if (!out.ok) return { ...base, error: failed(d, 'llm_failed', `Could not run the Claude Code test: ${out.message}`, true) };
  const { r } = out;
  if (r.code === null || r.code === 143) {
    return { ...base, error: failed(d, 'llm_timeout', 'Claude took too long to answer the test', true) };
  }
  const ev = readEvents(r.stdout, d.now());
  if (ev.limits !== null) d.onUsageLimits?.(ev.limits);
  const text = resultText(ev.result);
  const haystack = text || r.stderr;
  // markers first (P10-g 4)
  if (SIGNED_OUT_MARKERS.some((m) => haystack.includes(m))) {
    return { ...base, auth: 'signed_out', error: failed(d, 'llm_signed_out', text || 'Claude Code is signed out') };
  }
  if (LIMIT_RE.test(haystack)) {
    return { ...base, auth: 'limited', resetAt: parseResetAt(haystack, d.now()), error: failed(d, 'llm_limit', haystack) };
  }
  if (haystack.includes(CREDIT_MARKER)) return { ...base, error: failed(d, 'llm_credit', haystack) };
  // otherwise is_error or exit != 0 -> llm_failed, raw text kept (P10-d, P10-g 5)
  if (ev.result?.is_error === true || r.code !== 0 || !ev.result) {
    const msg = text || r.stderr.trim() || `claude exited with code ${String(r.code)}`;
    return { ...base, error: failed(d, 'llm_failed', msg, true) };
  }
  // DL-28 self-check: the CLI must be using the subscription login, not a key
  if (ev.apiKeySource === undefined) {
    return { ...base, error: failed(d, 'llm_failed', 'Claude Code did not report how it is signed in (init.apiKeySource missing)') };
  }
  if (ev.apiKeySource !== 'none') return { ...base, error: failed(d, 'llm_failed', API_KEY_MESSAGE) };
  return { ...base, auth: 'signed_in' };
}
