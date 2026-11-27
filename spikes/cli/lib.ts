// Throwaway spike code (S2, track cli). Never imported by the app. Run with plain `node`.
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';

/** Every flag in 08-llm-backends.md §4 (the capability probe list). */
export const REQUIRED_FLAGS = [
  '--input-format', '--output-format', '--verbose', '--session-id', '--resume', '--json-schema',
  '--tools', '--disallowedTools', '--permission-mode', '--safe-mode', '--strict-mcp-config',
  '--max-turns', '--append-system-prompt-file', '--model', '--effort',
] as const;

/** 08 §1: `claude --version` -> parse `^(\d+\.\d+\.\d+)`. */
export function parseVersion(out: string): string | null {
  const m = /^(\d+\.\d+\.\d+)/.exec(out.trim());
  return m ? m[1] : null;
}

/**
 * Collect every long flag mentioned in a `--help` text. `--x[-y]` expands to both `--x` and `--x-y`;
 * `--disallowedTools, --disallowed-tools` yields both spellings.
 */
export function parseHelpFlags(help: string): Set<string> {
  const flags = new Set<string>();
  for (const m of help.matchAll(/--[A-Za-z][A-Za-z0-9-]*(?:\[-[A-Za-z0-9-]+\])?/g)) {
    const tok = m[0];
    const b = /^(.*)\[(-[^\]]+)\]$/.exec(tok);
    if (b) { flags.add(b[1]); flags.add(b[1] + b[2]); } else flags.add(tok);
  }
  return flags;
}

export function missingFlags(help: string, required: readonly string[] = REQUIRED_FLAGS): string[] {
  const have = parseHelpFlags(help);
  return required.filter((f) => !have.has(f));
}

/** Q-S-r11: process.env minus exactly ANTHROPIC_API_KEY and ANTHROPIC_AUTH_TOKEN, plus KINE_RUN_ID. */
export function childEnv(runId: string, base: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) {
    if (v === undefined || k === 'ANTHROPIC_API_KEY' || k === 'ANTHROPIC_AUTH_TOKEN') continue;
    env[k] = v;
  }
  env.KINE_RUN_ID = runId;
  return env;
}

/** Names (never values) of inherited vars that could rank auth / change behaviour (Q-S-r11 caveat). */
export function inheritedClaudeVarNames(base: NodeJS.ProcessEnv = process.env): string[] {
  return Object.keys(base).filter((k) => /^(CLAUDE|ANTHROPIC)/.test(k)).sort();
}

/** Redaction: $HOME -> <HOME>, e-mail -> <REDACTED:email>, URLs -> <URL>, listed secrets -> <SECRET>. */
export function redact(text: string, opts: { home?: string; secrets?: string[] } = {}): string {
  let out = text;
  for (const s of opts.secrets ?? []) if (s.length >= 4) out = out.split(s).join('<SECRET>');
  out = out.replace(/\S*?\/\.spike-out\/cli\/signed-out-[A-Za-z0-9]+/g, '<SPIKE_OUT>/cli/signed-out-<TMP>');
  const home = opts.home ?? homedir();
  if (home && home !== '/') out = out.split(home).join('<HOME>');
  out = out.replace(/https?:\/\/[^\s)'"<>]+/g, '<URL>');
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<REDACTED:email>');
  return out;
}

/** KINE_SPIKE_OUT, default <main checkout root>/.spike-out/cli (Spike conventions). Created if missing. */
export function outDir(track = 'cli'): string {
  let base = process.env.KINE_SPIKE_OUT;
  if (!base) {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
    base = join(dirname(common), '.spike-out', track);
  }
  base = resolve(base);
  mkdirSync(base, { recursive: true });
  return base;
}

export interface CaptureResult { code: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean; elapsedMs: number; error?: string }

/** spawn with an args array, `shell:false` (12-security §1). */
export function spawnCapture(
  bin: string, args: string[],
  opts: { env?: Record<string, string>; cwd?: string; stdin?: string; timeoutMs?: number } = {},
): Promise<CaptureResult> {
  return new Promise((resolveP) => {
    const t0 = Date.now();
    let stdout = ''; let stderr = ''; let timedOut = false; let settled = false;
    const done = (r: Partial<CaptureResult>) => {
      if (settled) return; settled = true; clearTimeout(timer);
      resolveP({ code: null, signal: null, stdout, stderr, timedOut, elapsedMs: Date.now() - t0, ...r });
    };
    const child = spawn(bin, args, { env: opts.env, cwd: opts.cwd, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, opts.timeoutMs ?? 30000);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => done({ error: e.message }));
    child.on('close', (code, signal) => done({ code, signal }));
    child.stdin.on('error', () => {});
    child.stdin.end(opts.stdin ?? '');
  });
}

/** S2.2: identity-bearing keys in `auth status` JSON (e-mail, org, account/user IDs) are masked; the rest is kept. */
const IDENTITY_KEY = /email|org|account|user|uuid|subscription|plan|loginExpiresAt|(^|_)id$|Id$/i;
export function redactAuthStatus(value: unknown, opts: { home?: string } = {}): Record<string, unknown> {
  const walk = (v: unknown, key: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    if (typeof v === 'string') return IDENTITY_KEY.test(key) ? '<REDACTED>' : redact(v, opts);
    return v;
  };
  return walk(value, '') as Record<string, unknown>;
}

/** 08 §6 signed-out markers found in a text. */
export const SIGNED_OUT_MARKERS = ['Not logged in', 'authentication_failed', 'OAuth session expired'] as const;
export function findMarkers(text: string): string[] {
  return SIGNED_OUT_MARKERS.filter((m) => text.includes(m));
}

/** Shape of a `claude -p --output-format json` result: key names and scalar fields only. */
export function pingSummary(stdout: string): Record<string, unknown> {
  let o: Record<string, unknown>;
  try { o = JSON.parse(stdout); } catch { return { parsed: false }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { parsed: false };
  const usage = o.usage && typeof o.usage === 'object' ? Object.keys(o.usage as object) : [];
  return { parsed: true, keys: Object.keys(o), type: o.type, subtype: o.subtype, is_error: o.is_error, total_cost_usd: roundCost(o.total_cost_usd), usageKeys: usage, markers: findMarkers(stdout) };
}

/** Fixtures never carry an exact cost: round to 2 decimals in code (DL-17: recorded, never computed on). */
export function roundCost(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : undefined;
}

const ID_KEYS = /^(session_id|sessionId|uuid|id|tool_use_id|parent_tool_use_id|request_id|requestId|message_id)$/;
const COST_KEYS = /^(total_cost_usd|costUSD|cost_usd)$/;
const IDENTITY_EVENT_KEY = /email|org|account|subscription|plan|loginExpiresAt/i;
const stableId = (s: string) => `<ID:${createHash('sha256').update(s).digest('hex').slice(0, 8)}>`;

/** S2.3: redact a stream-json event / result for a fixture. IDs hashed (stable), cost rounded, identity masked. */
export function redactEvent(value: unknown, opts: { home?: string; spikeOut?: string } = {}): unknown {
  const str = (t: string) => {
    let out = t;
    if (opts.spikeOut) out = out.split(opts.spikeOut).join('<SPIKE_OUT>');
    const home = opts.home ?? homedir();
    // Claude Code encodes project paths with '-' (e.g. scratchpad dirs): mask the encoded home too.
    out = out.split(home.replace(/[/.]/g, '-')).join('<HOME-ENC>');
    out = out.replace(/\/tmp\/cc-socks\/\d+\.sock/g, '<TMP>/cc-socks/<PID>.sock');
    out = out.replace(/\/private\/tmp\/claude-\d+/g, '<TMP>/claude-<UID>');
    out = out.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) => stableId(m));
    return redact(out, { home });
  };
  const walk = (v: unknown, key: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    if (typeof v === 'number' && COST_KEYS.test(key)) return roundCost(v);
    if (typeof v === 'string') {
      if (ID_KEYS.test(key)) return stableId(v);
      if (key === 'signature' && v.length > 40) return `<B64:${createHash('sha256').update(v).digest('hex').slice(0, 16)}>`;
      if (IDENTITY_EVENT_KEY.test(key)) return '<REDACTED>';
      return str(v);
    }
    return v;
  };
  return walk(value, '');
}
