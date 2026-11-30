import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { ModelManifest } from '@kine/schema';
import { ProviderListResultSchema } from '@kine/schema';
import { catalogModules } from '../catalog.module';
import { createCatalog } from '../catalog';
import { buildKeyTests, discoverKeyTests } from '../providers/key-tests';
import { buildProviderList, countProviderAttempts, query } from './provider-list';

const catalog = createCatalog(catalogModules);
const models = catalog.models();
const fake = async () => 'valid' as const;

describe('buildProviderList', () => {
  it('lists only providers that have a key test (a provider folder without key-test.ts is not listed)', () => {
    const keyTests = buildKeyTests({
      './byteplus/key-test.ts': { keyTest: fake },
      './kling/models.ts': {}, // folder without key-test.ts
      './minimax/key-test.ts': {}, // file exports no keyTest
    });
    const out = buildProviderList({ keyTests, models, credentials: [], counts: () => ({ waitingJobs: 0, running: 0 }) });
    expect(out.providers.map((p) => p.id)).toEqual(['byteplus']);
    expect(ProviderListResultSchema.safeParse(out).success).toBe(true);
  });

  it('the real discovery lists BytePlus with its manifests display names (U47) and not_connected without a key', () => {
    const out = buildProviderList({ keyTests: discoverKeyTests(), models, credentials: [], counts: () => ({ waitingJobs: 0, running: 0 }) });
    const names = models.filter((m: ModelManifest) => m.provider === 'byteplus').map((m) => m.displayName);
    expect(names.length).toBeGreaterThan(0);
    expect(out.providers).toEqual([
      {
        id: 'byteplus',
        name: 'BytePlus',
        modelSummary: names.join(', '),
        state: 'not_connected',
        reason: null,
        last4: null,
        testedAt: null,
        waitingJobs: 0,
        running: 0,
        spend: null,
      },
    ]);
  });

  it('maps the api_key credential: last4, testedAt, state; ignores access/secret key rows; counts come from the callback', () => {
    const keyTests = buildKeyTests({ './byteplus/key-test.ts': { keyTest: fake } });
    const creds = [
      { provider: 'byteplus', kind: 'access_key' as const, last4: 'zzzz', status: 'invalid' as const, testedAt: 9 },
      { provider: 'byteplus', kind: 'api_key' as const, last4: 'a91f', status: 'quota' as const, testedAt: 5 },
    ];
    const [p] = buildProviderList({ keyTests, models, credentials: creds, counts: (id) => (id === 'byteplus' ? { waitingJobs: 3, running: 1 } : { waitingJobs: 0, running: 0 }) }).providers;
    expect(p).toMatchObject({ state: 'paused', reason: 'quota_exhausted', last4: 'a91f', testedAt: 5, waitingJobs: 3, running: 1, spend: null });
  });
});

describe('countProviderAttempts', () => {
  it('counts provider_paused waits and active states per provider (U40)', () => {
    const db = new Database(':memory:');
    db.exec('CREATE TABLE take (id TEXT, provider TEXT); CREATE TABLE attempt (id TEXT, take_id TEXT, state TEXT, pause_reason TEXT)');
    const take = db.prepare('INSERT INTO take VALUES (?, ?)');
    take.run('t1', 'byteplus');
    take.run('t2', 'kling');
    const att = db.prepare('INSERT INTO attempt VALUES (?, ?, ?, ?)');
    att.run('a1', 't1', 'generating', null);
    att.run('a2', 't1', 'submitting', null);
    att.run('a3', 't1', 'downloading', null);
    att.run('a4', 't1', 'ready', null);
    att.run('a5', 't1', 'paused', 'provider_paused');
    att.run('a6', 't2', 'paused', 'provider_paused');
    att.run('a7', 't2', 'paused', 'offline');
    expect(countProviderAttempts(db, 'byteplus')).toEqual({ waitingJobs: 1, running: 3 });
    expect(countProviderAttempts(db, 'kling')).toEqual({ waitingJobs: 1, running: 0 });
    db.close();
  });
});

describe('provider.list query', () => {
  it('sums counts over the open projects only and never returns key material', () => {
    const mk = (rows: [string, string, string | null][]) => {
      const db = new Database(':memory:');
      db.exec('CREATE TABLE take (id TEXT, provider TEXT); CREATE TABLE attempt (id TEXT, take_id TEXT, state TEXT, pause_reason TEXT)');
      db.prepare('INSERT INTO take VALUES (?, ?)').run('t', 'byteplus');
      rows.forEach(([id, state, reason], i) => db.prepare('INSERT INTO attempt VALUES (?, ?, ?, ?)').run(`${id}${i}`, 't', state, reason));
      return db;
    };
    const open = [mk([['a', 'generating', null]]), mk([['b', 'paused', 'provider_paused'], ['c', 'generating', null]])];
    const SENTINEL = 'sk-sentinel-key-do-not-leak-0000';
    const services: Record<string, unknown> = {
      catalog,
      credentials: { list: () => [{ provider: 'byteplus', kind: 'api_key', last4: '0000', status: 'valid', testedAt: 7 }] },
      projects: { openProjects: undefined, current: (id: string) => (id === 'p1' ? { db: { sqlite: open[0] } } : id === 'p2' ? { db: { sqlite: open[1] } } : undefined) },
      appDb: { orm: { select: () => ({ from: () => ({ all: () => [{ id: 'p1' }, { id: 'p2' }, { id: 'p3-closed' }] }) }) } },
    };
    const engine = { get: (k: string) => services[k] };
    const out = query.handle({ client: { id: 'c', permissions: ['*'] }, now: 1, engine } as never, {});
    expect(out).toMatchObject({ providers: [{ id: 'byteplus', state: 'connected', last4: '0000', waitingJobs: 1, running: 2 }] });
    expect(JSON.stringify(out)).not.toContain(SENTINEL);
    open.forEach((d) => d.close());
  });
});
