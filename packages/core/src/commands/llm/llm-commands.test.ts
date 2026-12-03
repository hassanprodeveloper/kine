import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { BackendStatusSchema, LlmStatusSchema, eventSchemas, type LlmStatusEvent } from '@kine/schema';
import { EventLog } from '../../events/log';
import { MemoryEventStore } from '../../events/memory-store';
import { NodeProcessRunner } from '../../host/node-process';
import type { ProcessRunner, SpawnOptions } from '../../host/ports';
import { createClaudeCliBackend } from '../../llm/backends/claude-cli';
import { createLlmRegistry } from '../../llm/registry';
import { LlmStatusService } from '../../llm/status';
import type { EngineContext } from '../../modules';
import { discoverCommands } from '../registry';
import type { CommandDef, HandlerCtx } from '../define';
import { command as detect } from './detect';
import { command as openLogin } from './open-login';
import { command as setPath } from './set-path';
import { command as test } from './test';

const TMP = mkdtempSync(`${tmpdir()}/kine-login-`);
afterAll(() => rmSync(TMP, { recursive: true, force: true }));
const FAKE = fileURLToPath(new URL('../../../../../tooling/fake-claude/claude', import.meta.url));

function rig(scenario: string, runner: ProcessRunner = new NodeProcessRunner({ killGraceMs: 100 }), platform: NodeJS.Platform = process.platform, fileExists?: () => boolean) {
  const store = new Map<string, unknown>([
    ['llm.status', null],
    ['llm.claude-cli', { path: FAKE, model: '', effort: '', inheritUserConfig: false, configDir: '' }],
  ]);
  const settings = { get: (k: string) => store.get(k), set: (k: string, v: unknown) => void store.set(k, v), all: () => ({}) };
  const registry = createLlmRegistry();
  registry.register(
    createClaudeCliBackend({
      runner,
      getOverridePath: () => (store.get('llm.claude-cli') as { path: string }).path,
      now: () => 1,
      platform,
      env: { ...process.env, KINE_FAKE_CLAUDE_SCENARIO: scenario, ANTHROPIC_API_KEY: 'sk-test-stripped' },
      tempDir: TMP,
      ...(fileExists ? { fileExists } : {}),
    }),
  );
  const log = new EventLog(new MemoryEventStore(), { clock: { now: () => 7 } });
  const events: LlmStatusEvent[] = [];
  const updated: unknown[] = [];
  log.on('llm.status', (e) => events.push(e.data));
  log.on('settings.updated', (e) => void updated.push(e.data));
  const svc = new LlmStatusService({ backend: () => registry.default(), settings: settings as never, events: () => log, tx: (fn) => fn(), now: () => 1 });
  const appDb = { sqlite: { transaction: (fn: () => unknown) => () => fn() } };
  const engine = { get: (k: string) => ({ llmStatus: svc, llmRegistry: registry, appEvents: log, settings, appDb })[k as 'llmStatus'] } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 1, engine } as HandlerCtx;
  return { ctx, events, store, updated };
}
const run = async <T extends CommandDef>(def: T, ctx: HandlerCtx, payload: unknown): Promise<unknown> =>
  def.handle(ctx, def.payload.parse(payload));

describe('llm.* command handlers (Q-1-42)', () => {
  it('are discovered by convention', () => {
    const types = [...discoverCommands().keys()];
    expect(types).toEqual(expect.arrayContaining(['llm.detect', 'llm.test', 'llm.openLogin', 'llm.setPath']));
  });

  it('llm.detect: signed in -> BackendStatus + one llm.status event', async () => {
    const { ctx, events, store } = rig('ok');
    const r = BackendStatusSchema.parse(await run(detect, ctx, {}));
    expect(r).toMatchObject({ status: 'installed', version: '2.1.330', auth: 'signed_in', authMethod: 'claude.ai' });
    expect(events).toHaveLength(1);
    expect(LlmStatusSchema.parse(events[0])).toMatchObject({ backend: 'claude-cli', installed: true, compatibility: 'ok', auth: 'signed_in' });
    expect(store.get('llm.status')).toEqual(events[0]);
  });

  it('llm.detect: signed out (exit 1) -> signed_out', async () => {
    const { ctx, events } = rig('signed-out');
    const r = BackendStatusSchema.parse(await run(detect, ctx, {}));
    expect(r.auth).toBe('signed_out');
    expect(events[0]?.auth).toBe('signed_out');
  });

  it('llm.detect: nothing installed -> not_installed', async () => {
    const { ctx, store, events } = rig('ok', { spawn: () => Promise.reject(Object.assign(new Error('x'), { code: 'ENOENT' })) }, process.platform, () => false);
    store.set('llm.claude-cli', { path: '', model: '', effort: '', inheritUserConfig: false, configDir: '' });
    const r = BackendStatusSchema.parse(await run(detect, ctx, {}));
    expect(r.status).toBe('not_installed');
    expect(events[0]).toMatchObject({ installed: false });
  });

  it('llm.test: ping ok, with the stripped key the fake never sees', async () => {
    const { ctx, events } = rig('ok');
    const r = BackendStatusSchema.parse(await run(test, ctx, {}));
    expect(r.error).toBeUndefined();
    expect(r.auth).toBe('signed_in');
    expect(events.at(-1)?.auth).toBe('signed_in');
  });

  it('llm.test: signed-out ping -> llm_signed_out', async () => {
    const { ctx } = rig('signed-out');
    const r = BackendStatusSchema.parse(await run(test, ctx, {}));
    expect(r.error?.code).toBe('llm_signed_out');
  });

  it('llm.test: an API-key ping fails with the DL-28 message', async () => {
    const { ctx } = rig('api-key');
    const r = BackendStatusSchema.parse(await run(test, ctx, {}));
    expect(r.error?.message).toBe('Claude CLI is using an API key, not your subscription login');
  });

  it('llm.setPath: stores the path and re-detects', async () => {
    const { ctx, store, updated } = rig('ok');
    store.set('llm.claude-cli', { path: '', model: '', effort: '', inheritUserConfig: false, configDir: '' });
    const r = BackendStatusSchema.parse(await run(setPath, ctx, { path: FAKE }));
    expect((store.get('llm.claude-cli') as { path: string }).path).toBe(FAKE);
    // Q-1-103: one settings.updated with the whole new value, schema-valid
    expect(updated).toEqual([{ changes: { 'llm.claude-cli': { path: FAKE, model: '', effort: '', inheritUserConfig: false, configDir: '' } } }]);
    expect(eventSchemas['settings.updated']?.safeParse(updated[0]).success).toBe(true);
    expect(r).toMatchObject({ status: 'installed', source: 'override' });
    expect(setPath.payload.safeParse({ path: '' }).success).toBe(false);
  });

  it('llm.openLogin: macOS spawns `open -a Terminal <.command>`', async () => {
    const calls: { file: string; args: string[]; opts: SpawnOptions }[] = [];
    const real = new NodeProcessRunner({ killGraceMs: 100 });
    const runner: ProcessRunner = {
      spawn: (file, args, opts) => {
        if (file === 'open') {
          calls.push({ file, args, opts });
          return Promise.resolve({ code: 0, signal: null, stdout: '', stderr: '' });
        }
        return real.spawn(file, args, opts);
      },
    };
    const { ctx } = rig('ok', runner, 'darwin');
    expect(await run(openLogin, ctx, {})).toEqual({ opened: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args.slice(0, 2)).toEqual(['-a', 'Terminal']);
    const script = calls[0]!.args[2]!;
    // TMP holds backslashes on Windows: compare the directory and the file name separately, not as a regex.
    expect(script.replace(/\\/g, '/')).toBe(`${TMP.replace(/\\/g, '/')}/${script.replace(/\\/g, '/').split('/').pop()}`);
    expect(script).toMatch(/claude-login-\d+\.command$/);
    expect(existsSync(script)).toBe(true);
    // Windows reports mode 0o666 for files (https://nodejs.org/api/fs.html#class-fsstats), so the mode assert is POSIX-only.
    if (process.platform !== 'win32') expect(statSync(script).mode & 0o777).toBe(0o700);
    // the next call removes the previous file (now() is constant, so the name repeats and is recreated)
    await run(openLogin, ctx, {});
    expect(calls).toHaveLength(2);
    expect(existsSync(calls[1]!.args[2]!)).toBe(true);
  });
});

describe('llm.* optional backend field (DL-47)', () => {
  const cases = [
    ['llm.detect', detect, {}],
    ['llm.test', test, {}],
    ['llm.openLogin', openLogin, {}],
    ['llm.setPath', setPath, { path: FAKE }],
  ] as const;

  it.each(cases)('%s: a registered backend id behaves like the default', async (_n, def, extra) => {
    const ok: ProcessRunner = { spawn: () => Promise.resolve({ code: 0, signal: null, stdout: '', stderr: '' }) };
    rmSync(`${TMP}/claude-login-1.command`, { force: true }); // earlier openLogin tests leave their script
    const { ctx } = rig('ok', def === openLogin ? ok : undefined, 'darwin');
    await expect(run(def, ctx, { ...extra, backend: 'claude-cli' })).resolves.toBeDefined();
  });

  it.each(cases)('%s: an unregistered backend id -> invalid_request, no state touched', async (_n, def, extra) => {
    const { ctx, events, store, updated } = rig('ok');
    const before = JSON.stringify([...store]);
    await expect(run(def, ctx, { ...extra, backend: 'nope' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(JSON.stringify([...store])).toBe(before);
    expect(events).toHaveLength(0);
    expect(updated).toHaveLength(0);
  });

  it.each(cases)('%s: an empty backend id fails payload validation', (_n, def, extra) => {
    expect(def.payload.safeParse({ ...extra, backend: '' }).success).toBe(false);
  });
});
