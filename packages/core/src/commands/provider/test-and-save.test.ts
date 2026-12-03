import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { errors, MockAgent } from 'undici';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { createCredentialsRepo, type CredentialsRepo } from '../../app/credentials';
import { createSettingsRepo } from '../../app/settings';
import { EventLog } from '../../events/log';
import { MemoryEventStore } from '../../events/memory-store';
import type { EngineContext } from '../../modules';
import { createBytePlusClient } from '../../providers/byteplus/client';
import { command } from './test-and-save';

const KEY = 'sk-sentinel-new-key-do-not-leak-ABCD';
const OLD = 'sk-sentinel-old-key-do-not-leak-WXYZ';
const NOW = 1_700_000_000_000;

let dir: string;
let db: AppDb;
let repo: CredentialsRepo;
let log: EventLog;
let agent: MockAgent;
let seen: string[];
let saves: string[];
let logs: string[];

function ctx(): Parameters<typeof command.handle>[0] {
  const client = createBytePlusClient({
    secrets: { get: async () => OLD },
    dispatcher: agent,
    log: { debug: (o, m) => void logs.push(JSON.stringify([o, m])), warn: (o, m) => void logs.push(JSON.stringify([o, m])) },
  });
  // The real vault encrypts through main; this stand-in stores what the vault stores (ciphertext row + last4).
  const secretVault = {
    save: async (provider: string, kind: 'api_key', value: string) => {
      saves.push(value);
      const last4 = value.length >= 12 ? value.slice(-4) : null;
      repo.save(provider, kind, Buffer.from('cipher'), last4);
      return { last4 };
    },
  };
  const services: Record<string, unknown> = {
    byteplus: client,
    credentials: repo,
    secretVault,
    appEvents: log,
    appDb: db,
    settings: createSettingsRepo(db),
  };
  const engine = { get: (k: string) => services[k] } as unknown as EngineContext;
  return { client: { id: 'c', permissions: ['*'] }, commandId: 'cmd-1', now: NOW, engine };
}
const models = (headers?: Record<string, string>) =>
  agent.get('https://ark.ap-southeast.bytepluses.com').intercept({ path: '/api/v3/models', method: 'GET', ...(headers ? { headers } : {}) });
const run = (value = KEY, provider = 'byteplus') => Promise.resolve(command.handle(ctx(), { provider, value }));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-testsave-'));
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../../migrations') });
  repo = createCredentialsRepo(db);
  repo.save('byteplus', 'api_key', Buffer.from('old'), '9999');
  repo.setStatus('byteplus', 'api_key', 'valid', 5);
  repo.save('byteplus', 'access_key', Buffer.from('a'), 'ak01');
  repo.setStatus('byteplus', 'access_key', 'valid', 6);
  log = new EventLog(new MemoryEventStore(), { clock: { now: () => NOW } });
  seen = [];
  saves = [];
  logs = [];
  log.on('provider.status', (e) => void seen.push(JSON.stringify(e.data)));
  agent = new MockAgent();
  agent.disableNetConnect();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const untouched = () => {
  expect(saves).toEqual([]);
  expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'valid', testedAt: 5, last4: '9999' });
  expect(seen).toEqual([]);
};

describe('provider.testAndSave afterSave hook', () => {
  function spied(saveImpl?: () => Promise<{ last4: string | null }>) {
    const order: string[] = [];
    const real = createBytePlusClient({ secrets: { get: async () => OLD }, dispatcher: agent });
    const client = { ...real, clearKeyCache: () => void order.push('clear') };
    const services = {
      byteplus: client,
      credentials: repo,
      appEvents: log,
      appDb: db,
      secretVault: { save: async () => (order.push('save'), saveImpl ? saveImpl() : { last4: 'ABCD' }) },
    };
    const engine = { get: (k: string) => (services as Record<string, unknown>)[k] } as unknown as EngineContext;
    return { order, handle: () => Promise.resolve(command.handle({ ...ctx(), engine }, { provider: 'byteplus', value: KEY })) };
  }

  it('on success the client key cache is cleared exactly once, after the save', async () => {
    const s = spied();
    models().reply(200, { data: [] });
    await s.handle();
    expect(s.order).toEqual(['save', 'clear']);
  });

  it('quota also saves, then clears once', async () => {
    const s = spied();
    models().reply(403, { error: { code: 'AccountOverdueError', message: 'm' } });
    await s.handle();
    expect(s.order).toEqual(['save', 'clear']);
  });

  it.each([
    ['invalid', () => models().reply(401, { error: { code: 'AuthenticationError', message: 'm' } })],
    ['forbidden', () => models().reply(403, { error: { code: 'AccessDenied', message: 'm' } })],
    ['rate_limited', () => models().reply(429, {})],
    ['unreachable', () => models().replyWithError(new errors.ConnectTimeoutError())],
  ])('%s: nothing is saved and the cache is not cleared', async (_n, arm) => {
    const s = spied();
    arm();
    await expect(s.handle()).rejects.toBeDefined();
    expect(s.order).toEqual([]);
  });

  it('a failing vault save does not clear the cache', async () => {
    const s = spied(() => Promise.reject(new Error('vault unavailable')));
    models().reply(200, { data: [] });
    await expect(s.handle()).rejects.toThrow('vault unavailable');
    expect(s.order).toEqual(['save']);
  });
});

describe('provider.testAndSave client key cache', () => {
  it('after a valid save, the next client request sends the new key, not the cached old one', async () => {
    let stored = OLD; // what the vault store would return
    const client = createBytePlusClient({ secrets: { get: async () => stored }, dispatcher: agent });
    const c = ctx();
    const services = { byteplus: client, credentials: repo, appEvents: log, appDb: db, secretVault: { save: async (_p: string, _k: string, v: string) => ((stored = v), { last4: 'ABCD' }) } };
    const engine = { get: (k: string) => (services as Record<string, unknown>)[k] } as unknown as EngineContext;
    models({ authorization: `Bearer ${OLD}` }).reply(200, { data: [] });
    await client.request('GET', '/models'); // warms the cached key with OLD
    models({ authorization: `Bearer ${KEY}` }).reply(200, { data: [] });
    await command.handle({ ...c, engine }, { provider: 'byteplus', value: KEY });
    models({ authorization: `Bearer ${KEY}` }).reply(200, { data: [] });
    await expect(client.request('GET', '/models')).resolves.toMatchObject({ status: 200 });
  });
});

describe('provider.testAndSave', () => {
  it('valid: tests the pasted key (not the saved one), saves it, stores valid + testedAt, emits ok, returns last4/status only', async () => {
    models({ authorization: `Bearer ${KEY}` }).reply(200, { data: [] });
    const out = await run();
    expect(out).toEqual({ status: 'valid', last4: 'ABCD', testedAt: NOW });
    expect(saves).toEqual([KEY]);
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'valid', testedAt: NOW, last4: 'ABCD' });
    expect(seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'ok', reason: null })]);
  });

  it('valid replaces the old key and resets nothing else (access_key row keeps its status)', async () => {
    models().reply(200, { data: [] });
    await run();
    expect(repo.get('byteplus', 'access_key')).toMatchObject({ status: 'valid', testedAt: 6 });
  });

  it('quota: the key is saved as quota and provider.status is paused (quota_exhausted)', async () => {
    models().reply(403, { error: { code: 'AccountOverdueError', message: 'm' } });
    expect(await run()).toEqual({ status: 'quota', last4: 'ABCD', testedAt: NOW });
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'quota', testedAt: NOW });
    expect(seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'paused', reason: 'quota_exhausted' })]);
  });

  it('invalid: refuses with the G9 copy, saves nothing, keeps the existing key', async () => {
    models().reply(401, { error: { code: 'AuthenticationError', message: 'm' } });
    await expect(run()).rejects.toMatchObject({ kine: { code: 'auth_invalid', message: 'Key rejected by BytePlus. Paste it again.' } });
    untouched();
  });

  it('forbidden -> permission_denied, nothing saved', async () => {
    models().reply(403, { error: { code: 'AccessDenied', message: 'm' } });
    await expect(run()).rejects.toMatchObject({ kine: { code: 'permission_denied' } });
    untouched();
  });

  it('rate_limited -> rate_limited, retryable, nothing saved', async () => {
    models().reply(429, {});
    await expect(run()).rejects.toMatchObject({ kine: { code: 'rate_limited', retryable: true, message: 'BytePlus is rate limiting requests. Wait a minute, then test the key again.' } });
    untouched();
  });

  it('unreachable -> network_unreachable, retryable, nothing saved', async () => {
    models().replyWithError(new errors.ConnectTimeoutError());
    await expect(run()).rejects.toMatchObject({ kine: { code: 'network_unreachable', retryable: true, message: 'Could not reach BytePlus. Check your connection, then test the key again.' } });
    untouched();
  });

  it('unknown provider is refused before any request', async () => {
    await expect(run(KEY, 'nope')).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    untouched();
  });

  it('first key (no existing row) is saved on valid', async () => {
    repo.remove('byteplus', 'api_key');
    models().reply(200, { data: [] });
    expect(await run()).toMatchObject({ status: 'valid', last4: 'ABCD' });
    expect(repo.get('byteplus', 'api_key')?.status).toBe('valid');
  });

  it('sentinel: the key is in no result, event, stored row, or thrown error', async () => {
    const outcomes: unknown[] = [];
    models().reply(200, { data: [] });
    outcomes.push(await run());
    models().reply(401, { error: { code: 'AuthenticationError', message: `bad ${KEY}` } });
    outcomes.push(await run().catch((e: unknown) => e));
    models().reply(403, { error: { code: 'AccessDenied', message: `no ${KEY}` } });
    outcomes.push(await run().catch((e: unknown) => e));
    models().replyWithError(new errors.ConnectTimeoutError());
    outcomes.push(await run().catch((e: unknown) => e));
    const blob = JSON.stringify([outcomes, outcomes.map((o) => (o instanceof Error ? [o.message, o.stack ?? ''] : [])), seen, repo.list(), logs]);
    expect(blob).not.toContain(KEY);
    expect(blob).not.toContain(OLD);
  });
});
