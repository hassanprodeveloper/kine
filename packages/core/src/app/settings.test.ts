import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { AppSettingsSchema } from '@kine/schema';
import { openAppDb, type AppDb } from './db';
import { KineErrorException } from '../errors';
import { createSettingsRepo } from './settings';

const root = resolve(__dirname, '../../../..');
let dir: string;
let db: AppDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-settings-'));
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: root, temp: dir, migrations: join(root, 'migrations') });
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

it('returns defaults, round-trips, and all() is zod-valid', () => {
  const s = createSettingsRepo(db);
  expect(s.get('llm.default')).toBe('claude-cli');
  s.set('llm.claude-cli', { path: '/x/claude', model: 'm', effort: 'high', inheritUserConfig: true, configDir: '' });
  expect(s.get('llm.claude-cli').path).toBe('/x/claude');
  s.set('tracker.latencyEwma', { 'm|720p|le5': 12.5 });
  s.set('dev.flags', { exampleFlag: true });
  expect(s.get('tracker.latencyEwma')).toEqual({ 'm|720p|le5': 12.5 });
  expect(() => AppSettingsSchema.parse(s.all())).not.toThrow();
  s.set('onboarding.completedAt', 5);
  s.set('onboarding.completedAt', 6);
  expect(s.get('onboarding.completedAt')).toBe(6);
});

it('invalid JSON or invalid shape in a row -> KineError internal, no crash', () => {
  const s = createSettingsRepo(db);
  db.sqlite.prepare("INSERT INTO settings(key, value_json) VALUES ('dev.flags', '{nope')").run();
  db.sqlite.prepare("INSERT INTO settings(key, value_json) VALUES ('onboarding.completedAt', '\"x\"')").run();
  for (const k of ['dev.flags', 'onboarding.completedAt'] as const) {
    try {
      s.get(k);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(KineErrorException);
      expect((e as KineErrorException).kine.code).toBe('internal');
    }
  }
});

it('set rejects invalid values with KineError internal', () => {
  const s = createSettingsRepo(db);
  // @ts-expect-error wrong type on purpose
  expect(() => s.set('onboarding.completedAt', 'x')).toThrow(KineErrorException);
});

it('newer-schema app.db opens read-only: reads work, writes are refused', () => {
  db.sqlite.prepare('INSERT INTO __drizzle_migrations(hash, created_at) VALUES (?, ?)').run('future', 9e15);
  db.close();
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: root, temp: dir, migrations: join(root, 'migrations') });
  expect(db.readOnly).toBe(true);
  const s = createSettingsRepo(db);
  expect(s.get('llm.default')).toBe('claude-cli');
  expect(() => s.set('onboarding.completedAt', 1)).toThrow();
});

it('a stale projectsRoot row parses and is ignored (DL-95)', () => {
  db.sqlite.prepare("INSERT INTO settings(key, value_json) VALUES ('projectsRoot', '\"/old\"')").run();
  const s = createSettingsRepo(db);
  const all = s.all() as Record<string, unknown>;
  expect('projectsRoot' in all).toBe(false);
  expect(() => AppSettingsSchema.parse(all)).not.toThrow();
});
