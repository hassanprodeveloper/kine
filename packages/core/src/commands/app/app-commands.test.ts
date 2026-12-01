import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commandSchemas, eventSchemas, querySchemas } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { EventLog } from '../../events/log';
import { MemoryEventStore } from '../../events/memory-store';
import { createSettingsRepo, type SettingsRepo } from '../../app/settings';
import type { EngineContext } from '../../modules';
import { query as freeSpace } from '../../queries/storage-free-space';
import { command as onboardingComplete } from './onboarding-complete';
import { command as settingsUpdate } from './settings-update';

let dir: string;
let db: AppDb;
let settings: SettingsRepo;
let now = 1000;
let log: EventLog;
let emitted: { type: string; data: unknown }[];

function ctx() {
  const services: Record<string, unknown> = { settings, appEvents: log, appDb: db };
  const engine = { get: (k: string) => services[k] } as unknown as EngineContext;
  return { client: { id: 'c', permissions: ['*'] }, now, engine };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-appcmd-'));
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../../migrations') });
  settings = createSettingsRepo(db);
  log = new EventLog(new MemoryEventStore(), { clock: { now: () => now } });
  emitted = [];
  log.on('settings.updated', (e) => void emitted.push({ type: e.type, data: e.data }));
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('settings.update', () => {
  const parse = (v: unknown) => settingsUpdate.payload.safeParse(v);

  it('is registered in the schema registry', () => {
    expect(commandSchemas['settings.update']).toBeDefined();
    expect(commandSchemas['onboarding.complete']).toBeDefined();
    expect(querySchemas['storage.freeSpace']).toBeDefined();
  });

  it('rejects unknown keys, engine-owned keys and unknown nested keys', () => {
    expect(parse({ patch: { nope: 1 } }).success).toBe(false);
    expect(parse({ patch: { 'llm.status': null } }).success).toBe(false);
    expect(parse({ patch: { 'tracker.latencyEwma': {} } }).success).toBe(false);
    expect(parse({ patch: { 'onboarding.completedAt': 5 } }).success).toBe(false);
    expect(parse({ patch: { defaults: { nope: 1 } } }).success).toBe(false);
    expect(parse({ extra: 1, patch: {} }).success).toBe(false);
  });

  it('rejects invalid values', () => {
    expect(parse({ patch: { projectsRoot: 5 } }).success).toBe(false);
    expect(parse({ patch: { defaults: { duration: 'long' } } }).success).toBe(false);
    expect(parse({ patch: { 'llm.default': 'other' } }).success).toBe(false);
    expect(parse({ patch: { 'dev.flags': { a: 'yes' } } }).success).toBe(false);
    expect(parse({ patch: { 'models.disabled': ['a', 'b'] } }).success).toBe(true);
    expect(parse({ patch: { 'models.disabled': 'a' } }).success).toBe(false);
    expect(parse({ patch: { 'models.disabled': [1] } }).success).toBe(false);
  });

  it('applies a patch, deep-merging object settings, and returns the settings', async () => {
    settings.set('defaults', { ...settings.get('defaults'), imageModel: 'img-1', draft: true });
    const p = settingsUpdate.payload.parse({
      patch: { projectsRoot: '/p', defaults: { videoModel: 'seedance-2.5' }, 'dev.flags': { exampleFlag: true } },
    });
    const out = await settingsUpdate.handle(ctx(), p);
    expect(settings.get('projectsRoot')).toBe('/p');
    expect(settings.get('defaults')).toMatchObject({ imageModel: 'img-1', draft: true, videoModel: 'seedance-2.5' });
    expect(settings.get('dev.flags')).toEqual({ exampleFlag: true });
    expect(out.settings.projectsRoot).toBe('/p');
    expect(settingsUpdate.result.safeParse(out).success).toBe(true);
  });

  it('emits settings.updated with the new whole values of the changed keys only', async () => {
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: { projectsRoot: '/p', defaults: { draft: true } } }));
    expect(emitted).toHaveLength(1);
    const changes = (emitted[0]!.data as { changes: Record<string, unknown> }).changes;
    expect(Object.keys(changes).sort()).toEqual(['defaults', 'projectsRoot']);
    expect(changes['defaults']).toMatchObject({ draft: true, imageModel: null });
    expect(eventSchemas['settings.updated']?.safeParse(emitted[0]!.data).success).toBe(true);
  });

  it('dev.flags merges per flag and false turns a flag off', async () => {
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: { 'dev.flags': { a: true, b: true } } }));
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: { 'dev.flags': { a: false } } }));
    expect(settings.get('dev.flags')).toEqual({ a: false, b: true });
  });

  it('models.disabled replaces the stored array whole (PV2)', async () => {
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: { 'models.disabled': ['a', 'b'] } }));
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: { 'models.disabled': ['b'] } }));
    expect(settings.get('models.disabled')).toEqual(['b']);
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: { 'models.disabled': [] } }));
    expect(settings.get('models.disabled')).toEqual([]);
  });

  it('a failing write emits nothing', async () => {
    const bad = { patch: { defaults: { duration: 5 } } };
    const set = settings.set.bind(settings);
    settings.set = (k, v) => {
      if (k === 'defaults') throw new Error('boom');
      set(k, v);
    };
    await expect(Promise.resolve().then(() => settingsUpdate.handle(ctx(), settingsUpdate.payload.parse(bad)))).rejects.toThrow('boom');
    expect(emitted).toEqual([]);
  });

  it('settings.updated schema rejects excluded and unknown keys', () => {
    const s = eventSchemas['settings.updated']!;
    expect(s.safeParse({ changes: { 'llm.status': null } }).success).toBe(false);
    expect(s.safeParse({ changes: { nope: 1 } }).success).toBe(false);
    expect(s.safeParse({ changes: { projectsRoot: 5 } }).success).toBe(false);
    expect(s.safeParse({ changes: { projectsRoot: '/p' } }).success).toBe(true);
  });

  it('an empty patch changes nothing', async () => {
    const before = settings.all();
    await settingsUpdate.handle(ctx(), settingsUpdate.payload.parse({ patch: {} }));
    expect(settings.all()).toEqual(before);
    expect(emitted).toEqual([]);
  });
});

describe('onboarding.complete', () => {
  it('sets onboarding.completedAt to now and keeps the first completion', async () => {
    expect(settings.get('onboarding.completedAt')).toBeNull();
    expect(await onboardingComplete.handle(ctx(), {})).toEqual({ completedAt: 1000 });
    expect(settings.get('onboarding.completedAt')).toBe(1000);
    expect(emitted.map((e) => e.data)).toEqual([{ changes: { 'onboarding.completedAt': 1000 } }]);
    now = 2000;
    expect(await onboardingComplete.handle(ctx(), {})).toEqual({ completedAt: 1000 });
    expect(settings.get('onboarding.completedAt')).toBe(1000);
    expect(emitted).toHaveLength(1); // the re-run emitted nothing
  });
});

describe('storage.freeSpace', () => {
  it('returns free bytes for an existing path', async () => {
    const out = await freeSpace.handle(ctx(), { path: dir });
    expect(out.freeBytes).toBeGreaterThan(0);
    expect(freeSpace.result.safeParse(out).success).toBe(true);
  });
  it('uses the nearest existing parent for a folder that is not created yet', async () => {
    const out = await freeSpace.handle(ctx(), { path: join(dir, 'a', 'b') });
    expect(out.freeBytes).toBeGreaterThan(0);
  });
  it('rejects a relative path at the handler too', async () => {
    await expect(Promise.resolve(freeSpace.handle(ctx(), { path: 'rel/dir' }))).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });
  it('rejects an empty or relative path', () => {
    expect(freeSpace.payload.safeParse({ path: '' }).success).toBe(false);
    expect(freeSpace.payload.safeParse({ path: 'rel/dir' }).success).toBe(false);
  });
});
