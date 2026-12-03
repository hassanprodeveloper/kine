import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendStatus } from '@kine/schema';
import { NodeProcessRunner } from '../../../host/node-process';
import type { ProcessRunner, SpawnOptions, SpawnResult } from '../../../host/ports';
import { LIMIT_RE, checkClaudeAuth, parseResetAt, testClaude, type ClaudeRunDeps } from './auth';
import { childEnv } from './env';

// Spy on fs reads: Kine must never open files under the user's Claude config dir (08 §2, 08 credentials rule).
const opened: string[] = [];
vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  const wrap =
    <F extends (...a: never[]) => unknown>(f: F): F =>
    ((...a: Parameters<F>) => {
      opened.push(String(a[0]));
      return f(...a);
    }) as F;
  return { ...real, readFileSync: wrap(real.readFileSync), openSync: wrap(real.openSync), readdirSync: wrap(real.readdirSync) };
});

const FAKE = fileURLToPath(new URL('../../../../../../tooling/fake-claude/claude', import.meta.url));
const FIX = fileURLToPath(new URL('../../../../test/fixtures/claude-cli/', import.meta.url));

const installed: BackendStatus = {
  backend: 'claude-cli',
  status: 'installed',
  version: '2.1.330',
  path: FAKE,
  source: 'override',
  missingFlags: [],
  elapsedMs: 5,
  overrideIgnored: false,
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-auth-'));
  opened.length = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const fakeDeps = (scenario: string, extraBase: Record<string, string> = {}, log?: string): ClaudeRunDeps => ({
  runner: new NodeProcessRunner({ killGraceMs: 100 }),
  platform: process.platform,
  path: FAKE,
  env: childEnv({ configDir: '' }, {
    ...process.env,
    KINE_FAKE_CLAUDE_SCENARIO: scenario,
    ...(log ? { KINE_FAKE_CLAUDE_LOG: log } : {}),
    ...extraBase,
  }),
  now: () => 1_000_000,
});

type Call = { file: string; args: string[]; opts: SpawnOptions };
function stub(r: Partial<SpawnResult> | (() => never)): ProcessRunner & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    spawn(file, args, opts) {
      calls.push({ file, args, opts });
      if (typeof r === 'function') r();
      return Promise.resolve({ code: 0, signal: null, stdout: '', stderr: '', ...(r as Partial<SpawnResult>) });
    },
  };
}
const stubDeps = (runner: ProcessRunner, over: Partial<ClaudeRunDeps> = {}): ClaudeRunDeps => ({
  runner,
  platform: 'darwin',
  path: '/found/claude',
  env: { PATH: '/bin' },
  now: () => 1_000_000,
  ...over,
});
const ev = (o: object): string => `${JSON.stringify(o)}\n`;
const init = (src = 'none'): string => ev({ type: 'system', subtype: 'init', apiKeySource: src });
const result = (o: object): string => ev({ type: 'result', subtype: 'success', is_error: false, result: 'OK', ...o });

describe('checkClaudeAuth', () => {
  it('exit 0 -> signed_in with authMethod and loginExpiresAt (fixture, S2.2)', async () => {
    const fx = JSON.parse(readFileSync(`${FIX}auth-status-signed-in.json`, 'utf8')) as { stdoutJson: { authMethod: string; loginExpiresAt: string } };
    const s = await checkClaudeAuth(fakeDeps('ok'), installed);
    expect(s.auth).toBe('signed_in');
    expect(s.authMethod).toBe(fx.stdoutJson.authMethod);
    expect(s.loginExpiresAt).toBe(fx.stdoutJson.loginExpiresAt);
    expect(s.status).toBe('installed');
    expect(s.error).toBeUndefined();
  });

  it('exit 1 -> signed_out (fixture, S2.2)', async () => {
    const s = await checkClaudeAuth(fakeDeps('signed-out'), installed);
    expect(s.auth).toBe('signed_out');
    expect(s.authMethod).toBe('none');
  });

  it('runs `auth status` with the computed env and no credential reads', async () => {
    const runner = stub({ stdout: '{"loggedIn":true,"authMethod":"claude.ai","loginExpiresAt":"2030-01-01T00:00:00Z"}' });
    const d = stubDeps(runner);
    await checkClaudeAuth(d, installed);
    expect(runner.calls).toHaveLength(1);
    expect(runner.calls[0]).toMatchObject({ file: '/found/claude', args: ['auth', 'status'] });
    expect(runner.calls[0]!.opts.env).toBe(d.env);
    expect(opened.filter((p) => /\.claude|credentials/.test(p))).toEqual([]);
  });

  it('never reads files under the Claude config dir (real run through the fake)', async () => {
    await checkClaudeAuth(fakeDeps('ok'), installed);
    await testClaude(fakeDeps('ok'), installed);
    expect(opened.filter((p) => /\.claude|credentials|keychain/i.test(p))).toEqual([]);
  });

  it('exit 0 with unparseable stdout is still signed_in (exit code decides, 08 §2)', async () => {
    const s = await checkClaudeAuth(stubDeps(stub({ stdout: 'not json' })), installed);
    expect(s.auth).toBe('signed_in');
    expect(s.authMethod).toBeNull();
  });

  it('unknown authMethod values map to null', async () => {
    const s = await checkClaudeAuth(stubDeps(stub({ stdout: '{"authMethod":"mystery"}' })), installed);
    expect(s.authMethod).toBeNull();
  });

  it('other exit codes -> llm_failed, no auth state', async () => {
    const s = await checkClaudeAuth(stubDeps(stub({ code: 2, stderr: 'boom' })), installed);
    expect(s.auth).toBeUndefined();
    expect(s.error?.code).toBe('llm_failed');
    expect(s.error?.message).toContain('boom');
  });

  it('a spawn failure is reported, not thrown', async () => {
    const s = await checkClaudeAuth(
      stubDeps(stub(() => {
        throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
      })),
      installed,
    );
    expect(s.error?.code).toBe('llm_failed');
    expect(s.error?.message).toContain('ENOENT');
  });

  it.each(['not_installed', 'outdated'] as const)('does not spawn when detect says %s', async (status) => {
    const runner = stub({});
    const base = { ...installed, status };
    expect(await checkClaudeAuth(stubDeps(runner), base)).toEqual(base);
    expect(runner.calls).toHaveLength(0);
  });

  it('wraps a Windows .cmd shim through cmd.exe with constant args (Q-1-67/Q-1-70)', async () => {
    const runner = stub({ stdout: '{}' });
    await checkClaudeAuth(stubDeps(runner, { platform: 'win32', path: 'C:\\Users\\me\\AppData\\Roaming\\npm\\claude.cmd' }), installed);
    expect(runner.calls[0]).toMatchObject({ file: 'cmd.exe' });
    expect(runner.calls[0]!.opts.windowsVerbatimArguments).toBe(true);
    expect(runner.calls[0]!.args.at(-1)).toContain('auth status');
  });
});

describe('testClaude (Q-1-53, DL-28)', () => {
  it('spawns the stream-json ping with the message on stdin, never in argv', async () => {
    const runner = stub({ stdout: init() + result({}) });
    await testClaude(stubDeps(runner), installed);
    const c = runner.calls[0]!;
    expect(c.args).toEqual([
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--tools', '', '--max-turns', '1',
    ]);
    expect(c.args.join(' ')).not.toContain('Reply with OK');
    expect(JSON.parse(c.opts.stdin ?? '')).toMatchObject({
      type: 'user',
      message: { role: 'user', content: [{ type: 'text', text: 'Reply with OK' }] },
    });
    expect(c.opts.env).toEqual({ PATH: '/bin' });
  });

  it('reports a rate_limit_event from the ping through onUsageLimits (DL-81); a malformed one changes nothing', async () => {
    const got: unknown[] = [];
    const line = `{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","rateLimitType":"five_hour","unifiedWindows":{"five_hour":{"utilization":0.01,"resetsAt":1796214000,"status":"allowed"},"seven_day":{"utilization":0.23,"resetsAt":1796644800,"status":"allowed"}}}}\n`;
    const d = stubDeps(stub({ stdout: init() + line + result({}) }), { onUsageLimits: (l) => void got.push(l) });
    expect((await testClaude(d, installed)).auth).toBe('signed_in');
    expect(got).toEqual([
      { backend: 'claude-cli', observedAt: 1_000_000, windows: [
        { id: 'session', usedPercent: 1, resetsAt: 1796214000000, status: 'allowed' },
        { id: 'weekly', usedPercent: 23, resetsAt: 1796644800000, status: 'allowed' },
      ] },
    ]);
    const bad: unknown[] = [];
    await testClaude(stubDeps(stub({ stdout: init() + '{"type":"rate_limit_event","rate_limit_info":"x"}\n' + result({}) }), { onUsageLimits: (l) => void bad.push(l) }), installed);
    expect(bad).toEqual([]);
  });

  it('ok -> signed_in, no error (real run through the fake)', async () => {
    const log = join(dir, 'log.ndjson');
    const s = await testClaude(fakeDeps('ok', {}, log), installed);
    expect(s.auth).toBe('signed_in');
    expect(s.error).toBeUndefined();
    const call = JSON.parse(readFileSync(log, 'utf8').trim().split('\n')[0]!) as { stdin: string; argv: string[] };
    expect(call.stdin).toContain('Reply with OK');
    expect(call.argv).toContain('--tools');
  });

  it('a stripped ANTHROPIC_API_KEY never reaches the CLI, so the ping passes', async () => {
    const log = join(dir, 'log.ndjson');
    const d = fakeDeps('ok', {}, log);
    d.env = childEnv({ configDir: '' }, { ...process.env, ANTHROPIC_API_KEY: 'sk-test', KINE_FAKE_CLAUDE_SCENARIO: 'ok', KINE_FAKE_CLAUDE_LOG: log });
    const s = await testClaude(d, installed);
    expect(s.error).toBeUndefined();
    const call = JSON.parse(readFileSync(log, 'utf8').trim()) as { envNames: string[] };
    expect(call.envNames).not.toContain('ANTHROPIC_API_KEY');
  });

  it('fails when init.apiKeySource is not none (S2.3 strip-key shape)', async () => {
    const s = await testClaude(fakeDeps('api-key'), installed);
    expect(s.error?.code).toBe('llm_failed');
    expect(s.error?.message).toBe('Claude CLI is using an API key, not your subscription login');
    expect(s.auth).not.toBe('signed_in');
  });

  it('fails when the env was NOT stripped (the fake mirrors the key into init)', async () => {
    const d = fakeDeps('ok');
    d.env = { ...d.env, ANTHROPIC_API_KEY: 'sk-test' };
    const s = await testClaude(d, installed);
    expect(s.error?.message).toBe('Claude CLI is using an API key, not your subscription login');
  });

  it('signed-out ping fixture (S2.2) -> llm_signed_out', async () => {
    const fx = JSON.parse(readFileSync(`${FIX}ping-signed-out.json`, 'utf8')) as { result: string };
    expect(fx.result).toBe('Not logged in · Please run /login');
    const s = await testClaude(fakeDeps('signed-out'), installed);
    expect(s.auth).toBe('signed_out');
    expect(s.error?.code).toBe('llm_signed_out');
  });

  it('finds the result event by type, not position, and ignores subtype (P10-g)', async () => {
    const out = init() + result({ is_error: true, subtype: 'success', result: 'Not logged in · Please run /login' }) + ev({ type: 'system', subtype: 'session_state_changed' });
    const s = await testClaude(stubDeps(stub({ code: 1, stdout: out })), installed);
    expect(s.error?.code).toBe('llm_signed_out');
  });

  it.each(['authentication_failed', 'OAuth session expired'])('marker %s -> llm_signed_out', async (m) => {
    const s = await testClaude(stubDeps(stub({ code: 1, stdout: init() + result({ is_error: true, result: `x ${m} y` }) })), installed);
    expect(s.error?.code).toBe('llm_signed_out');
    expect(s.auth).toBe('signed_out');
  });

  it('error_* subtypes read errors[] joined (P10-g 3)', async () => {
    const out = init() + ev({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['a', 'Not logged in', 'b'] });
    const s = await testClaude(stubDeps(stub({ code: 1, stdout: out })), installed);
    expect(s.error?.code).toBe('llm_signed_out');
  });

  it('usage limit text -> limited with resetAt (UNVERIFIED text, 08 §6)', async () => {
    const s = await testClaude(fakeDeps('limit'), installed);
    expect(s.auth).toBe('limited');
    expect(s.error?.code).toBe('llm_limit');
    expect(typeof s.resetAt === 'number' || s.resetAt === null).toBe(true);
  });

  it('credit marker -> llm_credit', async () => {
    const s = await testClaude(stubDeps(stub({ code: 1, stdout: init() + result({ is_error: true, result: 'Credit balance is too low' }) })), installed);
    expect(s.error?.code).toBe('llm_credit');
  });

  it('any other is_error or exit != 0 -> retryable llm_failed keeping the raw text (P10-d)', async () => {
    const s = await testClaude(stubDeps(stub({ code: 1, stdout: init() + result({ is_error: true, result: 'Invalid API key · Fix external API key' }) })), installed);
    expect(s.error).toMatchObject({ code: 'llm_failed', retryable: true });
    expect(s.error?.message).toContain('Invalid API key');
    const e = await testClaude(stubDeps(stub({ code: 3, stderr: 'unknown option --x' })), installed);
    expect(e.error?.code).toBe('llm_failed');
    expect(e.error?.message).toContain('unknown option --x');
  });

  it('timeout / SIGTERM (code null or 143) -> llm_timeout', async () => {
    const s = await testClaude(stubDeps(stub({ code: null, signal: 'SIGTERM' })), installed);
    expect(s.error?.code).toBe('llm_timeout');
    const t = await testClaude(stubDeps(stub({ code: 143 })), installed);
    expect(t.error?.code).toBe('llm_timeout');
  });

  it('a ping without an init event cannot prove apiKeySource -> fails', async () => {
    const s = await testClaude(stubDeps(stub({ stdout: result({}) })), installed);
    expect(s.error?.code).toBe('llm_failed');
  });

  it('a Windows .cmd shim cannot carry the empty --tools arg: reported, not thrown (Q-1-67)', async () => {
    const runner = stub({});
    const s = await testClaude(stubDeps(runner, { platform: 'win32', path: 'C:\\n\\claude.cmd' }), installed);
    expect(runner.calls).toHaveLength(0);
    expect(s.error?.code).toBe('llm_failed');
  });
});

describe('helpers', () => {
  it('LIMIT_RE matches the 08 §6 usage-limit text', () => {
    expect(LIMIT_RE.test("You've hit your weekly limit · resets Mon 9am")).toBe(true);
    expect(LIMIT_RE.test('You\'ve hit your Opus limit · resets 3pm')).toBe(true);
    expect(LIMIT_RE.test('hello')).toBe(false);
  });

  it('parseResetAt reads "<H>[:MM](am|pm)" as the next local occurrence, else null (format UNVERIFIED)', () => {
    const now = new Date(2026, 11, 1, 10, 0, 0).getTime();
    expect(parseResetAt("You've hit your session limit · resets 3pm", now)).toBe(new Date(2026, 11, 1, 15, 0, 0).getTime());
    expect(parseResetAt("You've hit your session limit · resets 9:30am", now)).toBe(new Date(2026, 11, 2, 9, 30, 0).getTime());
    expect(parseResetAt("You've hit your session limit · resets soonish", now)).toBeNull();
  });
});
