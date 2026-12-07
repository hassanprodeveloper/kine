import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClaudeCliSettingsSchema, type LlmRequest } from '@kine/schema';
import { NodeProcessRunner } from '../../../host/node-process';
import type { ProcessRunner, SpawnOptions, SpawnResult } from '../../../host/ports';
import type { LlmProgress, LlmRunCtx } from '../../backend';
import { STRIPPED_AUTH_ENV } from './env';
import { createClaudeCliBackend, type ClaudeCliDeps } from './index';
import { NPM_SHIM_HINT, runClaude, type RunDeps } from './run';

const FAKE = fileURLToPath(new URL('../../../../../../tooling/fake-claude/claude', import.meta.url));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SCHEMA = { title: 'conformance', type: 'object', properties: { firstLine: { type: 'string' } }, required: ['firstLine'] };

let dir: string;
let env: Record<string, string | undefined>;
let logFile: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-run-'));
  logFile = join(dir, 'calls.ndjson');
  env = { ...process.env, KINE_FAKE_CLAUDE_STATE: join(dir, 'state'), KINE_FAKE_CLAUDE_LOG: logFile };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const req = (over: Partial<LlmRequest> = {}): LlmRequest => ({
  stepId: 'conformance',
  runId: 'RUN1',
  sessionId: '3f2b8c1e-9d4a-4e0b-8a57-1c6d2e9f0a11',
  system: 'SYSTEM TEXT',
  user: 'Say hi',
  attachments: [],
  outputSchema: SCHEMA,
  workingDir: dir,
  timeoutMs: 20_000,
  maxTurns: 3,
  ...over,
});
const ctx = (signal = new AbortController().signal): LlmRunCtx & { progress: LlmProgress[] } => {
  const progress: LlmProgress[] = [];
  return { signal, progress, onProgress: (p) => void progress.push(p) };
};
const backendOf = (over: Partial<ClaudeCliDeps> = {}) =>
  createClaudeCliBackend({ runner: new NodeProcessRunner({ killGraceMs: 200 }), getOverridePath: () => FAKE, tempDir: dir, now: () => Date.now(), env, ...over });
const calls = (): { argv: string[]; cwd: string; envNames: string[]; stdin: string }[] =>
  (existsSync(logFile) ? readFileSync(logFile, 'utf8') : '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const streamCalls = () => calls().filter((c) => c.argv.includes('-p'));
const failure = (b: ReturnType<typeof backendOf>, p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('expected a rejection');
    },
    (x: unknown) => b.mapError(x),
  );
const arg = (argv: string[], flag: string): string | undefined => argv[argv.indexOf(flag) + 1];

describe('claude-cli run against fake claude', () => {
  it('spawns the 08 §4 argv in the project root, with the UUID session id and the stream-json user line', async () => {
    const r = await backendOf().run(req(), ctx());
    expect(r).toMatchObject({ output: { firstLine: 'kine-spike-notes-first-line-7f3a' }, session: req().sessionId, model: 'claude-opus-5-5', backendVersion: '2.1.330', costEstimateUsd: 0.05 });
    expect(r.tokens).toEqual({ input: 4, output: 188, cacheRead: 5647, cacheWrite: 5789 }); // recorded usage line (FB2-T02)
    expect(r.cacheLifetimeMs).toBe(3_600_000);
    const [c] = streamCalls();
    expect(c!.argv.slice(0, 7)).toEqual(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--session-id']);
    expect(arg(c!.argv, '--session-id')).toMatch(UUID);
    expect(arg(c!.argv, '--json-schema')).toBe(JSON.stringify(SCHEMA));
    expect(arg(c!.argv, '--tools')).toBe('');
    expect(arg(c!.argv, '--permission-mode')).toBe('dontAsk');
    expect(c!.argv).toContain('--safe-mode');
    expect(c!.argv).toContain('--strict-mcp-config');
    expect(arg(c!.argv, '--max-turns')).toBe('3');
    expect(realpathSync(c!.cwd)).toBe(realpathSync(dir));
    expect(JSON.parse(c!.stdin)).toEqual({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Say hi' }] }, parent_tool_use_id: null });
    expect(c!.stdin.endsWith('\n')).toBe(true);
  });

  it('writes system.md for the run and removes its temp dir afterwards', async () => {
    let seen = '';
    const runner: ProcessRunner = {
      spawn(file, args, opts) {
        const real = new NodeProcessRunner();
        if (!args.includes('--append-system-prompt-file')) return real.spawn(file, args, opts);
        const f = args[args.indexOf('--append-system-prompt-file') + 1]!;
        seen = readFileSync(f, 'utf8');
        expect(f).toMatch(/kine-claude-[^/\\]+[/\\]system\.md$/);
        return real.spawn(file, args, opts);
      },
    };
    await backendOf({ runner }).run(req(), ctx());
    expect(seen).toBe('SYSTEM TEXT');
    expect(readdirSync(dir).filter((n) => n.startsWith('kine-claude-'))).toEqual([]);
  });

  it('with skills: system.md carries the bodies, and the temp dir is gone after success and after failure', async () => {
    let seen = '';
    const spy = (): ProcessRunner => ({
      spawn(file, args, opts) {
        if (!args.includes('--append-system-prompt-file')) return new NodeProcessRunner().spawn(file, args, opts);
        seen = readFileSync(args[args.indexOf('--append-system-prompt-file') + 1]!, 'utf8');
        expect(args).not.toContain('--add-dir');
        return new NodeProcessRunner().spawn(file, args, opts);
      },
    });
    const skills = [{ name: 'alpha', body: 'A' }, { name: 'beta', body: 'B' }];
    await backendOf({ runner: spy() }).run(req({ skills }), ctx());
    expect(seen).toBe('SYSTEM TEXT\n\n## Skill: alpha\n\nA\n\n## Skill: beta\n\nB\n');
    expect(readdirSync(dir).filter((n) => n.startsWith('kine-claude-'))).toEqual([]);
    await backendOf({ runner: spy() }).run(req({ skills, workingDir: join(dir, 'missing') }), ctx()).catch(() => undefined);
    expect(readdirSync(dir).filter((n) => n.startsWith('kine-claude-'))).toEqual([]);
  });

  it('passes the computed env: every DL-28 variable gone, KINE_RUN_ID only added, CLAUDE_CONFIG_DIR only when set', async () => {
    for (const n of STRIPPED_AUTH_ENV) env[n] = 'secret';
    env.CLAUDE_CONFIG_DIR = '/user/cfg';
    await backendOf({ getConfigDir: () => '' }).run(req(), ctx());
    await backendOf({ getConfigDir: () => '/other' }).run(req({ sessionId: 'a'.repeat(8) + '-0000-4000-8000-000000000000' }), ctx());
    const [a, b] = streamCalls();
    for (const n of STRIPPED_AUTH_ENV) expect(a!.envNames).not.toContain(n);
    expect(a!.envNames).toContain('KINE_RUN_ID');
    expect(a!.envNames).toContain('CLAUDE_CONFIG_DIR');
    expect(b!.envNames).toContain('CLAUDE_CONFIG_DIR');
  });

  it('inheritUserConfig drops --safe-mode and --strict-mcp-config; model/effort come from settings', async () => {
    await backendOf({ getSettings: () => ({ inheritUserConfig: true, model: 'opus', effort: 'high' }) }).run(req(), ctx());
    const [c] = streamCalls();
    expect(c!.argv).not.toContain('--safe-mode');
    expect(c!.argv).not.toContain('--strict-mcp-config');
    expect(arg(c!.argv, '--model')).toBe('opus');
    expect(arg(c!.argv, '--effort')).toBe('high');
    expect(c!.argv).toContain('--disallowedTools');
  });

  it('attachments: Read tools and the file list in the prompt', async () => {
    await backendOf().run(req({ attachments: [{ relPath: 'refs/a.png', mime: 'image/png', purpose: 'look' }] }), ctx());
    const [c] = streamCalls();
    expect(arg(c!.argv, '--tools')).toBe('Read,Glob,Grep');
    expect(JSON.parse(c!.stdin).message.content[0].text).toContain('refs/a.png');
  });

  it('streams content-free phases and raw events to onProgress', async () => {
    const c = ctx();
    await backendOf().run(req(), c);
    const phases = c.progress.flatMap((p) => (typeof p.phase === 'string' ? [p.phase] : []));
    expect(phases).toEqual(expect.arrayContaining(['starting', 'reading', 'answering']));
    expect(c.progress.some((p) => p.kind === 'event' && p.event !== undefined)).toBe(true);
  });

  it('invalid then valid: continue resumes the SAME session id with only the issues, same flags', async () => {
    env.KINE_FAKE_CLAUDE_SCENARIO = 'invalid-then-valid';
    const b = backendOf();
    const first = await b.run(req(), ctx());
    expect(first.output).toEqual({ firstLine: 42 });
    const msg = 'Your previous output failed validation: firstLine: expected string; return the corrected object';
    const second = await b.continue!(first.session!, msg, ctx());
    expect(second.output).toEqual({ firstLine: 'kine-spike-notes-first-line-7f3a' });
    expect(second.session).toBe(first.session);
    const [c1, c2] = streamCalls();
    expect(arg(c2!.argv, '--resume')).toBe(arg(c1!.argv, '--session-id'));
    expect(c2!.argv).not.toContain('--session-id');
    expect(arg(c2!.argv, '--json-schema')).toBe(arg(c1!.argv, '--json-schema'));
    expect(JSON.parse(c2!.stdin).message.content[0].text).toBe(msg);
  });

  it('req.resume: argv has --resume and no --session-id, this turn\'s own schema, the same system text', async () => {
    const seen: string[] = [];
    const runner: ProcessRunner = {
      spawn(file, args, opts) {
        const i = args.indexOf('--append-system-prompt-file');
        if (i >= 0 && args.includes('--resume')) seen.push(readFileSync(args[i + 1]!, 'utf8'));
        return new NodeProcessRunner().spawn(file, args, opts);
      },
    };
    const b = backendOf({ runner });
    const first = await b.run(req(), ctx());
    const other = { ...SCHEMA, description: 'turn two' };
    const r = await b.run(req({ resume: first.session, sessionId: 'ignored', system: 'SYS TEXT', outputSchema: other }), ctx());
    expect(r.session).toBe(first.session);
    const [, c2] = streamCalls();
    expect(arg(c2!.argv, '--resume')).toBe(first.session);
    expect(c2!.argv).not.toContain('--session-id');
    expect(arg(c2!.argv, '--json-schema')).toBe(JSON.stringify(other));
    expect(seen).toEqual(['SYS TEXT']);
  });

  it('req.resume of an unknown session is llm_failed session_missing', async () => {
    const b = backendOf();
    const e = await failure(b, b.run(req({ resume: '00000000-0000-4000-8000-000000000000' }), ctx()));
    expect(e).toMatchObject({ code: 'llm_failed', providerCode: 'session_missing', retryable: true });
  });

  it('unknown session on resume falls back to a fresh run with the issues appended (08 §5, C-6)', async () => {
    env.KINE_FAKE_CLAUDE_SCENARIO = 'session-missing';
    const b = backendOf();
    const first = await b.run(req(), ctx());
    rmSync(join(dir, 'state'), { recursive: true, force: true }); // the CLI no longer knows the session
    const second = await b.continue!(first.session!, 'issues here', ctx());
    expect(second.output).toEqual({ firstLine: 'kine-spike-notes-first-line-7f3a' });
    expect(second.session).not.toBe(first.session);
    expect(second.session).toMatch(UUID);
    const [, resumed, fresh] = streamCalls();
    expect(arg(resumed!.argv, '--resume')).toBe(first.session);
    expect(arg(fresh!.argv, '--session-id')).toBe(second.session);
    expect(JSON.parse(fresh!.stdin).message.content[0].text).toBe('Say hi\n\nissues here');
  });

  it('a malformed result event is a retryable llm_failed, not a crash', async () => {
    env.KINE_FAKE_CLAUDE_SCENARIO = 'malformed';
    const b = backendOf();
    const e = await failure(b, b.run(req(), ctx()));
    expect(e).toMatchObject({ code: 'llm_failed', retryable: true });
    expect(e.message).toContain('malformed result event');
  });

  it('a missing project folder is llm_failed, never "not installed"', async () => {
    const b = backendOf();
    const e = await failure(b, b.run(req({ workingDir: join(dir, 'gone') }), ctx()));
    expect(e).toMatchObject({ code: 'llm_failed' });
    expect(e.message).toContain('Film folder not found');
    expect(streamCalls()).toHaveLength(0);
  });

  it('reports the child pid through ctx.onPid', async () => {
    const pids: number[] = [];
    await backendOf().run(req(), { ...ctx(), onPid: (p) => void pids.push(p) });
    expect(pids).toHaveLength(1);
    expect(pids[0]).toBeGreaterThan(1);
  });

  it('session entries go away: a second continue, or one after a failed run, is unknown', async () => {
    env.KINE_FAKE_CLAUDE_SCENARIO = 'invalid-then-valid';
    const b = backendOf();
    const first = await b.run(req(), ctx());
    await b.continue!(first.session!, 'fix', ctx());
    await expect(b.continue!(first.session!, 'again', ctx())).rejects.toMatchObject({ kine: { code: 'llm_failed' } });
    env.KINE_FAKE_CLAUDE_SCENARIO = 'signed-out';
    const sid = '11111111-1111-4111-8111-111111111111';
    await expect(b.run(req({ sessionId: sid }), ctx())).rejects.toBeDefined();
    await expect(b.continue!(sid, 'x', ctx())).rejects.toMatchObject({ kine: { message: expect.stringContaining('unknown session') } });
  });

  it('continue on a session this backend never ran is llm_failed', async () => {
    await expect(backendOf().continue!('nope', 'x', ctx())).rejects.toMatchObject({ kine: { code: 'llm_failed' } });
  });

  it.each([
    ['signed-out', 'llm_signed_out'],
    ['limit', 'llm_limit'],
    ['crash', 'internal'],
  ])('scenario %s rejects with %s', async (scenario, code) => {
    env.KINE_FAKE_CLAUDE_SCENARIO = scenario;
    const b = backendOf();
    const e = await failure(b, b.run(req(), ctx()));
    expect(e).toMatchObject({ code, scope: 'llm' });
  });

  it('hang past timeoutMs with no abort: killed, llm_timeout (exit 143)', async () => {
    env.KINE_FAKE_CLAUDE_SCENARIO = 'hang';
    const b = backendOf();
    const e = await failure(b, b.run(req({ timeoutMs: 400 }), ctx()));
    expect(e).toMatchObject({ code: 'llm_timeout', retryable: true });
  });

  it('hang then abort: SIGTERM, rejects generic and leaves no temp dir', async () => {
    env.KINE_FAKE_CLAUDE_SCENARIO = 'hang';
    const ac = new AbortController();
    const p = backendOf().run(req(), ctx(ac.signal));
    setTimeout(() => ac.abort(), 300);
    await expect(p).rejects.toMatchObject({ kine: { code: 'internal' } });
    expect(readdirSync(dir).filter((n) => n.startsWith('kine-claude-'))).toEqual([]);
  });

  it('a missing binary at spawn time is llm_not_installed', async () => {
    const real = new NodeProcessRunner();
    // detect works (so the path is cached), then the binary vanishes before the step runs
    const runner: ProcessRunner = {
      spawn: (file, args, opts) =>
        args.includes('--session-id') ? Promise.reject(Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' })) : real.spawn(file, args, opts),
    };
    const b = backendOf({ runner });
    const e = await failure(b, b.run(req(), ctx()));
    expect(e.code).toBe('llm_not_installed');
  });
});

describe('Windows npm shim (DL-39, Q-1-87)', () => {
  const shim = 'C:\\Users\\me\\AppData\\Roaming\\npm\\claude.cmd';
  type Call = { file: string; args: string[]; opts: SpawnOptions };
  const stub = (): ProcessRunner & { calls: Call[] } => {
    const calls: Call[] = [];
    return {
      calls,
      spawn(file, args, opts) {
        calls.push({ file, args, opts });
        const help = readFileSync(fileURLToPath(new URL('../../../../test/fixtures/claude-cli/help-2.1.330.txt', import.meta.url)), 'utf8');
        const r: SpawnResult = { code: 0, signal: null, stdout: args.join(' ').includes('--version') ? '2.1.330 (Claude Code)\n' : help, stderr: '' };
        return Promise.resolve(r);
      },
    };
  };
  const winBackend = (runner: ProcessRunner) =>
    backendOf({ runner, platform: 'win32', getOverridePath: () => shim, fileExists: () => true, home: 'C:\\Users\\me' });

  it('run fails fast with llm_incompatible and the hint; nothing is spawned for the run', async () => {
    const runner = stub();
    const b = winBackend(runner);
    const e = await failure(b, b.run(req(), ctx()));
    expect(e).toMatchObject({ code: 'llm_incompatible', message: NPM_SHIM_HINT });
    expect(runner.calls.some((c) => c.args.join(' ').includes('--session-id') || c.args.join(' ').includes('stream-json'))).toBe(false);
  });

  it('detect reports the shim as installed with the hint', async () => {
    const s = await winBackend(stub()).detect();
    expect(s).toMatchObject({ status: 'installed', path: shim, hint: NPM_SHIM_HINT });
  });

  it('a native claude.exe on Windows gets no hint', async () => {
    const exe = 'C:\\Users\\me\\.local\\bin\\claude.exe';
    const s = await backendOf({ runner: stub(), platform: 'win32', getOverridePath: () => exe, fileExists: () => true }).detect();
    expect(s.status).toBe('installed');
    expect(s.hint).toBeUndefined();
  });
});

describe('usage limits from the run stream (DL-81)', () => {
  const RL = '{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","rateLimitType":"five_hour","unifiedWindows":{"five_hour":{"utilization":0.01,"resetsAt":1796214000,"status":"allowed"},"seven_day":{"utilization":0.23,"resetsAt":1796644800,"status":"allowed"}}}}';
  const OK = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'x', structured_output: { firstLine: 'a' } });
  // A stub runner: no Claude Code process is spawned.
  const stubRunner = (lines: string[]): ProcessRunner => ({
    spawn: (_f: string, _a: string[], o: SpawnOptions): Promise<SpawnResult> => {
      o.onStdout?.(lines.join('\n') + '\n');
      return Promise.resolve({ code: 0, signal: null, stdout: '', stderr: '' } as unknown as SpawnResult);
    },
  } as unknown as ProcessRunner);
  const run = (lines: string[]) => {
    const got: unknown[] = [];
    const c: LlmRunCtx = { ...ctx(), onUsageLimits: (l) => void got.push(l) };
    const deps: RunDeps = {
      runner: stubRunner(lines), platform: 'darwin', now: () => 7, env: {}, tempDir: dir,
      settings: () => ClaudeCliSettingsSchema.parse({}),
      binary: () => Promise.resolve({ path: '/stub/claude', version: '2.1.333' }),
    };
    return runClaude(deps, req(), c).then(() => got);
  };

  it('a run that emits the line reports it once', async () => {
    const got = await run([RL, OK]);
    expect(got).toEqual([{ backend: 'claude-cli', observedAt: 7, windows: [
      { id: 'session', usedPercent: 1, resetsAt: 1796214000000, status: 'allowed' },
      { id: 'weekly', usedPercent: 23, resetsAt: 1796644800000, status: 'allowed' },
    ] }]);
  });
  it('a malformed line reports nothing', async () => {
    expect(await run(['{"type":"rate_limit_event","rate_limit_info":{"utilization":"x"}}', OK])).toEqual([]);
  });
});
