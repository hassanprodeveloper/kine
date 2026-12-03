// `llm.detect` for claude-cli (08 §1): find the binary the way a GUI app must, then version + capability probe.
import { posix, win32 } from 'node:path';
import { kineError } from '../../../errors';
import type { ProcessRunner, SpawnResult } from '../../../host/ports';
import type { BackendStatus, DetectSource } from '@kine/schema';
import { missingFlags } from './probe';
import { spawnTarget } from './spawn-target';

export const BACKEND_ID = 'claude-cli';
/** Minimum CLI version (08 §1 "Version rule", set 2026-11-27). */
export const MIN_VERSION = '2.1.330';
const LOGIN_SHELL_TIMEOUT_MS = 5000;
const QUICK_TIMEOUT_MS = 10_000;

export interface DetectDeps {
  runner: ProcessRunner;
  platform: NodeJS.Platform;
  home: string;
  env: Record<string, string | undefined>;
  /** `llm.claude-cli.path` setting; empty string = unset. */
  overridePath: string;
  fileExists(path: string): boolean;
  /** Test builds only: node binary that runs a `.mjs`/`.js` claude stand-in (Q-1-113). */
  scriptHost?: string;
  now(): number;
}

/** 08 §1: parse `^(\d+\.\d+\.\d+)`. */
export function parseVersion(out: string): string | null {
  const m = /^(\d+\.\d+\.\d+)/.exec(out.trim());
  return m?.[1] ?? null;
}

const nums = (v: string): number[] => v.split('.').map(Number);

export function isBelowMinimum(version: string): boolean {
  const a = nums(version);
  const b = nums(MIN_VERSION);
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}

const lines = (s: string): string[] =>
  s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

interface Found {
  path: string;
  source: DetectSource;
  overrideIgnored: boolean;
}

const isAbsolute = (platform: NodeJS.Platform, p: string): boolean =>
  (platform === 'win32' ? win32 : posix).isAbsolute(p);

type RunOutcome = { ok: true; r: SpawnResult } | { ok: false; error: string };

/** Keeps the spawn failure cause (ENOENT/EACCES/EINVAL...) instead of swallowing it. */
async function tryRun(
  d: DetectDeps,
  file: string,
  args: string[],
  timeoutMs: number,
  windowsVerbatimArguments?: boolean,
  env?: Record<string, string>,
): Promise<RunOutcome> {
  try {
    const opts = {
      timeoutMs,
      ...(windowsVerbatimArguments ? { windowsVerbatimArguments } : {}),
      ...(env ? { env: { ...d.env, ...env } as Record<string, string> } : {}),
    };
    return { ok: true, r: await d.runner.spawn(file, args, opts) };
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: typeof code === 'string' ? `${code}: ${msg}` : msg };
  }
}

/** Run the found claude binary, wrapping Windows batch files via cmd.exe (Q-1-67). */
function runClaude(d: DetectDeps, path: string, args: string[], timeoutMs: number): Promise<RunOutcome> {
  try {
    const t = spawnTarget(d.platform, path, args, d.scriptHost);
    return tryRun(d, t.file, t.args, timeoutMs, t.windowsVerbatimArguments, t.env);
  } catch (e) {
    // llm.detect never rejects: an unsafe path/arg becomes an `outdated` status with a hint.
    return Promise.resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}

const okOut = (o: RunOutcome): SpawnResult | null => (o.ok && o.r.code === 0 ? o.r : null);

/** Why a `--version`/`--help` run gave nothing usable, or null if it ran fine. */
function describeFailure(path: string, what: string, o: RunOutcome): string | null {
  if (!o.ok) return `Claude Code: could not run ${path}: ${o.error}`;
  if (o.r.code === 0) return null;
  const how = o.r.code === null ? `timed out or was killed (${o.r.signal ?? 'no signal'})` : `exit ${o.r.code}`;
  return `Claude Code did not respond to ${what} (${how})`;
}

async function findBinary(d: DetectDeps): Promise<Found | null> {
  // An override must be an absolute path to an existing file; otherwise it is ignored and flagged.
  const overrideIgnored = d.overridePath !== '' && !(isAbsolute(d.platform, d.overridePath) && d.fileExists(d.overridePath));
  const hit = (path: string, source: DetectSource): Found => ({ path, source, overrideIgnored });
  if (d.overridePath && !overrideIgnored) return hit(d.overridePath, 'override');
  if (d.platform === 'win32') {
    const r = okOut(await tryRun(d, 'where.exe', ['claude'], LOGIN_SHELL_TIMEOUT_MS));
    const first = r ? lines(r.stdout)[0] : undefined;
    if (first && d.fileExists(first)) return hit(first, 'where');
    const appData = d.env.APPDATA ?? `${d.home}\\AppData\\Roaming`;
    for (const p of [`${d.home}\\.local\\bin\\claude.exe`, `${appData}\\npm\\claude.cmd`]) {
      if (d.fileExists(p)) return hit(p, 'known-path');
    }
    return null;
  }
  const shell = d.env.SHELL ?? '/bin/zsh';
  // A killed (timed-out) shell exits with a null code: okOut ignores whatever it printed.
  const r = okOut(await tryRun(d, shell, ['-ilc', 'command -v claude'], LOGIN_SHELL_TIMEOUT_MS));
  const last = r ? lines(r.stdout).pop() : undefined;
  if (last?.startsWith('/') && d.fileExists(last)) return hit(last, 'login-shell');
  for (const p of [`${d.home}/.local/bin/claude`, '/opt/homebrew/bin/claude', '/usr/local/bin/claude']) {
    if (d.fileExists(p)) return hit(p, 'known-path');
  }
  const npm = okOut(await tryRun(d, 'npm', ['prefix', '-g'], LOGIN_SHELL_TIMEOUT_MS));
  const prefix = npm ? lines(npm.stdout).pop() : undefined;
  if (prefix) {
    const p = `${prefix}/bin/claude`;
    if (d.fileExists(p)) return hit(p, 'known-path');
  }
  return null;
}

export async function detectClaudeCli(d: DetectDeps): Promise<BackendStatus> {
  const t0 = d.now();
  const overrideSet = d.overridePath !== '';
  const done = (s: Omit<BackendStatus, 'backend' | 'elapsedMs' | 'missingFlags' | 'overrideIgnored'> & { missingFlags?: string[]; overrideIgnored?: boolean }): BackendStatus => ({
    backend: BACKEND_ID,
    missingFlags: [],
    overrideIgnored: false,
    ...s,
    elapsedMs: d.now() - t0,
  });

  const found = await findBinary(d);
  if (!found) {
    return done({ status: 'not_installed', version: null, path: null, source: null, overrideIgnored: overrideSet });
  }
  const outdated = (base: Omit<Parameters<typeof done>[0], 'status'>, reason: string, hint?: string): BackendStatus =>
    done({
      ...base,
      status: 'outdated',
      ...(hint ? { hint } : {}),
      error: kineError('llm_incompatible', reason, { scope: 'llm', at: d.now() }).kine,
    });
  const base = { version: null as string | null, path: found.path, source: found.source, overrideIgnored: found.overrideIgnored };

  const vOut = await runClaude(d, found.path, ['--version'], QUICK_TIMEOUT_MS);
  const vFail = describeFailure(found.path, '--version', vOut);
  if (vFail) return outdated(base, vFail, vOut.ok ? undefined : vOut.error);
  const version = parseVersion(okOut(vOut)?.stdout ?? '');
  const withVersion = { ...base, version };
  if (version === null) return outdated(withVersion, 'Claude Code version could not be read');
  if (isBelowMinimum(version)) return outdated(withVersion, `Claude Code ${version} is older than ${MIN_VERSION}`);

  const hOut = await runClaude(d, found.path, ['--help'], QUICK_TIMEOUT_MS);
  const hFail = describeFailure(found.path, '--help', hOut);
  if (hFail) return outdated(withVersion, hFail, hOut.ok ? undefined : hOut.error);
  const h = okOut(hOut);
  const missing = missingFlags(`${h?.stdout ?? ''}\n${h?.stderr ?? ''}`);
  if (missing.length > 0) {
    return outdated({ ...withVersion, missingFlags: missing }, `Claude Code lacks required flags: ${missing.join(', ')}`);
  }
  return done({ ...withVersion, status: 'installed' });
}
