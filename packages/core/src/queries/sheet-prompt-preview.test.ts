// sheet.promptPreview (Q-2-22): the same prompt and model sheet.generate would use.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './sheet-prompt-preview';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
const LOOK = '01JABCDEFGHJKMNPQRSTVWXYZ0';

let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Film','film',1,1,1)").run();
  db.prepare("INSERT INTO subject (id,kind,name,slug,fields_json,node_id) VALUES ('s1','location','Rooftop','rooftop','{}','n1')").run();
  db.prepare("INSERT INTO look (id,subject_id,name,slug,description) VALUES (?,'s1','Default','default','Wet concrete at dusk.')").run(LOOK);
});
afterEach(() => db.close());

function ctx(opts: { appModel?: string | null; projectId?: string } = {}) {
  const open = { db: { sqlite: db } };
  const catalog = {
    get: (id: string) => (id === 'seedream-5.5' ? { id, modality: 'image', displayName: 'Seedream 5.5' } : id === 'seedance-2.5' ? { id, modality: 'video', displayName: 'Seedance' } : undefined),
  };
  const settings = { get: () => ({ imageModel: opts.appModel ?? null }) };
  const engine = {
    get: (k: string) => (k === 'catalog' ? catalog : k === 'settings' ? settings : { current: (id: string) => (id === 'p' ? open : undefined) }),
  } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, projectId: opts.projectId ?? 'p' } as Parameters<typeof query.handle>[0];
}
const setSettings = (v: unknown): void => void db.prepare('UPDATE project SET settings_json = ?').run(JSON.stringify(v));

describe('sheet.promptPreview', () => {
  it('is discovered on the project stream with schemas', () => {
    expect(discoverQueries().get('sheet.promptPreview')?.stream).toBe('project');
    expect(querySchemas['sheet.promptPreview']).toBeDefined();
  });

  it('returns the template prompt (with the project style) and the project default image model', () => {
    setSettings({ defaultImageModel: 'seedream-5.5' });
    db.prepare('UPDATE project SET style_json = ?').run(JSON.stringify({ palette: 'teal' }));
    expect(query.handle(ctx(), { lookId: LOOK })).toEqual({
      prompt: 'One wide establishing image of Rooftop. Wet concrete at dusk. Style: palette teal.',
      modelId: 'seedream-5.5',
    });
  });

  it('adds the style block then the lock line when inAssetImages is on; neither when off (DL-104)', () => {
    setSettings({ defaultImageModel: 'seedream-5.5' });
    db.prepare('UPDATE project SET style_json = ?, style_lock_json = ?').run(
      JSON.stringify({ palette: 'teal' }),
      JSON.stringify({ version: 1, imageAssetId: 'a', axes: { lens: '35mm', light: '', palette: '', filmLook: '', texture: '', pace: '' }, lockedAt: 1 }),
    );
    const base = 'One wide establishing image of Rooftop. Wet concrete at dusk.';
    expect((query.handle(ctx(), { lookId: LOOK }) as { prompt: string }).prompt).toBe(`${base} Style: palette teal. Style lock: lens 35mm.`);
    db.prepare('UPDATE project SET style_policy_json = ?').run(JSON.stringify({ inAssetImages: false, inVideoPrompts: true }));
    expect((query.handle(ctx(), { lookId: LOOK }) as { prompt: string }).prompt).toBe(base);
    db.prepare('UPDATE project SET style_policy_json = ?, style_lock_json = NULL').run(JSON.stringify({ inAssetImages: true, inVideoPrompts: true }));
    expect((query.handle(ctx(), { lookId: LOOK }) as { prompt: string }).prompt).toBe(`${base} Style: palette teal.`);
  });

  it('falls back to the app default image model', () => {
    expect(query.handle(ctx({ appModel: 'seedream-5.5' }), { lookId: LOOK })).toMatchObject({ modelId: 'seedream-5.5' });
  });

  it('is invalid_request for an unknown look, no model, a non-image model or a closed project', () => {
    setSettings({ defaultImageModel: 'seedream-5.5' });
    expect(() => query.handle(ctx(), { lookId: '01JABCDEFGHJKMNPQRSTVWXYZ9' })).toThrow(/unknown look/);
    setSettings({});
    expect(() => query.handle(ctx(), { lookId: LOOK })).toThrow(/no image model/);
    setSettings({ defaultImageModel: 'seedance-2.5' });
    expect(() => query.handle(ctx(), { lookId: LOOK })).toThrow(/not an image model/);
    expect(() => query.handle(ctx({ projectId: 'x' }), { lookId: LOOK })).toThrow(/No film is open/);
  });
});
