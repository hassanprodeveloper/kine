// credits.upsert / credits.delete (V12-T06).
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CreditsDeletePayloadSchema, CreditsUpsertPayloadSchema, CreditsWriteManifestPayloadSchema } from '@kine/schema';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as upsert, meta as upsertMeta } from './upsert';
import { command as del, meta as delMeta } from './delete';
import { command as writeManifest, meta as writeManifestMeta } from './write-manifest';

const DIR = resolve(__dirname, '../../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','take','a.png','ready','imported',1)");
});
afterEach(() => db.close());

const ctx = (now = 10): HandlerCtx => {
  const open = { root: '/x', readOnly: false, db: { sqlite: db }, tx: <T>(fn: (t: { sqlite: unknown }) => T) => fn({ sqlite: db }) };
  const engine = { get: () => ({ current: () => open }) };
  return { client: { id: 'c', permissions: [] }, now, projectId: 'p', engine } as unknown as HandlerCtx;
};
const up = (entry: object, now?: number) => upsert.handle(ctx(now), CreditsUpsertPayloadSchema.parse({ entry }));
const base = { kind: 'music', name: 'Theme', ownership: 'third_party' };

describe('credits commands', () => {
  it('are discovered with metadata', () => {
    expect(discoverCommands().get('credits.upsert')).toBeDefined();
    expect(discoverCommands().get('credits.delete')).toBeDefined();
    expect(upsertMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
    expect(delMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: false, spend: 'none' });
  });
  it('inserts, then updates by id', () => {
    const { id } = up(base) as { id: string };
    expect(db.prepare('SELECT name, cleared, licence FROM credit_entry').get()).toEqual({ name: 'Theme', cleared: 0, licence: null });
    up({ ...base, id, name: 'Theme 2', cleared: true, licence: 'mine' }, 20);
    expect(db.prepare('SELECT name, cleared, licence, created_at, updated_at FROM credit_entry').all()).toEqual([{ name: 'Theme 2', cleared: 1, licence: 'mine', created_at: 10, updated_at: 20 }]);
  });
  it('refuses an unknown asset and an unknown id', () => {
    expect(() => up({ ...base, assetId: 'nope' })).toThrow(/unknown asset/);
    expect(() => up({ ...base, id: 'nope' })).toThrow(/unknown credit entry/);
    expect(up({ ...base, assetId: 'a1' })).toHaveProperty('id');
  });
  it('deletes stored rows only; a derived key is refused', () => {
    const { id } = up(base) as { id: string };
    expect(() => del.handle(ctx(), CreditsDeletePayloadSchema.parse({ id: 'asset:a1' }))).toThrow(/unknown credit entry/);
    expect(del.handle(ctx(), { id })).toEqual({ id });
    expect(db.prepare('SELECT COUNT(*) AS n FROM credit_entry').get()).toEqual({ n: 0 });
  });
});

describe('credits.writeManifest (V11-T03)', () => {
  const withRoot = (readOnly: boolean, root: string): HandlerCtx => {
    const open = { root, readOnly, db: { sqlite: db }, tx: <T>(fn: (t: { sqlite: unknown }) => T) => fn({ sqlite: db }) };
    return { client: { id: 'c', permissions: [] }, now: 77, projectId: 'p', engine: { get: () => ({ current: () => open }) } } as unknown as HandlerCtx;
  };
  it('is discovered, safe and reversible', () => {
    expect(discoverCommands().get('credits.writeManifest')).toBeDefined();
    expect(writeManifestMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });
  it('writes both files and returns the entry count and ledger flags', async () => {
    const root = mkdtempSync(join(tmpdir(), 'kine-wm-'));
    try {
      db.exec("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Film','film',1,1,1)");
      const r = await writeManifest.handle(withRoot(false, root), CreditsWriteManifestPayloadSchema.parse({}));
      expect(r).toMatchObject({ relPath: 'deliverable/manifest.json', entries: 1 });
      expect(r.flags.length).toBeGreaterThan(0);
      expect(readdirSync(join(root, 'deliverable')).sort()).toEqual(['CREDITS.md', 'manifest.json']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it('refuses a read-only (locked or closed) project and writes nothing', () => {
    const root = mkdtempSync(join(tmpdir(), 'kine-wm-'));
    try {
      expect(() => writeManifest.handle(withRoot(true, root), {})).toThrow(/read-only/);
      const closed = { client: { id: 'c', permissions: [] }, now: 1, projectId: undefined, engine: { get: () => ({ current: () => undefined }) } } as unknown as HandlerCtx;
      expect(() => writeManifest.handle(closed, {})).toThrow(/No film is open/);
      expect(existsSync(join(root, 'deliverable'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
