import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openProjectDb } from '../project/db';
import type { ModelManifest } from '@kine/schema';
import { ProviderListResultSchema } from '@kine/schema';
import { catalogModules } from '../catalog.module';
import { createCatalog } from '../catalog';
import { buildKeyTests, discoverKeyTests } from '../providers/key-tests';
import { buildProviderList, countProviderAttempts, query } from './provider-list';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A project.db migrated with the real migrations; each row is [state, pause_reason] of one attempt on a take of `provider`. */
function projectDb(rows: [string, string, string | null][]) {
  const dir = mkdtempSync(join(tmpdir(), 'kine-plist-'));
  dirs.push(dir);
  const db = openProjectDb(dir, { migrationsFolder: resolve(__dirname, '../../../../migrations/project') });
  const s = db.sqlite;
  s.pragma('foreign_keys = OFF'); // only the columns the count reads are populated
  const takes = new Set<string>();
  rows.forEach(([provider, state, reason], i) => {
    if (!takes.has(provider)) {
      takes.add(provider);
      s.prepare("INSERT INTO take (id, card_id, number, kind, provider, request_json, status, created_at) VALUES (?, ?, 1, 'draft', ?, '{}', 'generating', 1)").run(`t-${provider}`, `c-${provider}`, provider);
    }
    s.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, pause_reason, created_at) VALUES (?, ?, ?, 'user', ?, ?, 1)").run(`a${i}`, `t-${provider}`, i + 1, state, reason);
  });
  return db;
}

const catalog = createCatalog(catalogModules);
const models = catalog.models();
const fake = async () => 'valid' as const;

describe('buildProviderList settings (V14-T09)', () => {
  const keyTests = buildKeyTests({ './byteplus/key-test.ts': { keyTest: fake } });
  const counts = () => ({ waitingJobs: 0, running: 0 });
  it('lists each family with manifest limits and no stored values by default', () => {
    const row = buildProviderList({ keyTests, models, credentials: [], counts }).providers[0]!;
    expect(row.settings.length).toBeGreaterThan(0);
    const seedance = row.settings.find((x) => x.family === 'seedance')!;
    expect(seedance).toMatchObject({ concurrency: null, accountTier: null, enabled: true, concurrencyDefault: 3, concurrencyMax: 10 });
  });
  it('carries the stored row', () => {
    const stored = [{ provider: 'byteplus', family: 'seedance', concurrency: 2, accountTier: 'pro', enabled: false }];
    const row = buildProviderList({ keyTests, models, credentials: [], counts, stored }).providers[0]!;
    expect(row.settings.find((x) => x.family === 'seedance')).toMatchObject({ concurrency: 2, accountTier: 'pro', enabled: false });
    expect(ProviderListResultSchema.safeParse({ providers: [row] }).success).toBe(true);
  });
});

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

  it('the real discovery lists BytePlus and Kling with their manifests display names (U47) and not_connected without a key', () => {
    const out = buildProviderList({ keyTests: discoverKeyTests(), models, credentials: [], counts: () => ({ waitingJobs: 0, running: 0 }) });
    const names = models.filter((m: ModelManifest) => m.provider === 'byteplus').map((m) => m.displayName);
    expect(names.length).toBeGreaterThan(0);
    const klingNames = models.filter((m: ModelManifest) => m.provider === 'kling').map((m) => m.displayName);
    expect(klingNames.length).toBe(6);
    const googleNames = models.filter((m: ModelManifest) => m.provider === 'google').map((m) => m.displayName);
    expect(googleNames.length).toBe(3);
    const minimaxNames = models.filter((m: ModelManifest) => m.provider === 'minimax').map((m) => m.displayName);
    expect(minimaxNames.length).toBe(2);
    const openaiNames = models.filter((m: ModelManifest) => m.provider === 'openai').map((m) => m.displayName);
    expect(openaiNames.length).toBe(4);
    const base = { state: 'not_connected', reason: null, last4: null, testedAt: null, waitingJobs: 0, running: 0, spend: null };
    expect(out.providers).toMatchObject([
      { id: 'byteplus', name: 'BytePlus', modelSummary: names.join(', '), ...base },
      { id: 'google', name: 'Google', modelSummary: googleNames.join(', '), ...base },
      { id: 'kling', name: 'Kling', modelSummary: klingNames.join(', '), ...base },
      { id: 'minimax', name: 'MiniMax', modelSummary: minimaxNames.join(', '), ...base },
      { id: 'openai', name: 'OpenAI', modelSummary: openaiNames.join(', '), ...base },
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
    const db = projectDb([
      ['byteplus', 'generating', null],
      ['byteplus', 'submitting', null],
      ['byteplus', 'downloading', null],
      ['byteplus', 'ready', null],
      ['byteplus', 'paused', 'provider_paused'],
      ['kling', 'paused', 'provider_paused'],
      ['kling', 'paused', 'offline'],
    ]);
    expect(countProviderAttempts(db.sqlite, 'byteplus')).toEqual({ waitingJobs: 1, running: 3 });
    expect(countProviderAttempts(db.sqlite, 'kling')).toEqual({ waitingJobs: 1, running: 0 });
    db.close();
  });
});

describe('provider.list query', () => {
  it('sums counts over the open projects only and never returns key material', () => {
    const open = [projectDb([['byteplus', 'generating', null]]), projectDb([['byteplus', 'paused', 'provider_paused'], ['byteplus', 'generating', null]])];
    const SENTINEL = 'sk-sentinel-key-do-not-leak-0000';
    const services: Record<string, unknown> = {
      catalog,
      // the stub's rows carry the key as an extra field: a row spread into the output would leak it
      credentials: { list: () => [{ provider: 'byteplus', kind: 'api_key', last4: '0000', status: 'valid', testedAt: 7, ciphertext: SENTINEL, value: SENTINEL }] },
      projects: { current: (id: string) => (id === 'p1' ? { db: { sqlite: open[0]!.sqlite } } : id === 'p2' ? { db: { sqlite: open[1]!.sqlite } } : undefined) },
      appDb: { orm: { select: () => ({ from: () => ({ all: () => [{ id: 'p1' }, { id: 'p2' }, { id: 'p3-closed' }] }) }) } },
    };
    const engine = { get: (k: string) => services[k] };
    const out = query.handle({ client: { id: 'c', permissions: ['*'] }, now: 1, engine } as never, {});
    expect(out).toMatchObject({ providers: [{ id: 'byteplus', state: 'connected', last4: '0000', waitingJobs: 1, running: 2 }, { id: 'google', state: 'not_connected' }, { id: 'kling', state: 'not_connected' }, { id: 'minimax', state: 'not_connected' }, { id: 'openai', state: 'not_connected' }] });
    expect(JSON.stringify(out)).not.toContain(SENTINEL);
    open.forEach((d) => d.close());
  });
});
