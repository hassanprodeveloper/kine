// lesson.promoteToApp / lesson.setUseAppLessons (PL-51): one app row per lesson, approved model lessons only, per-film opt-in.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import * as appSchema from '../../app/schema';
import { enabledModelLessons } from '../../lessons/model-lessons';
import { discoverCommands } from '../registry';
import { command as promote, meta } from './promote-to-app';
import { command as setUse } from './set-use-app-lessons';

const load = (db: InstanceType<typeof Database>, dir: string): void => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(dir, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
};
let db: InstanceType<typeof Database>;
let app: InstanceType<typeof Database>;
const emitted: unknown[] = [];
beforeEach(() => {
  emitted.length = 0;
  db = new Database(':memory:');
  load(db, resolve(__dirname, '../../../../../migrations/project'));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO lesson (id,text,status,scope_kind,scope_id,model_id,card_kind) VALUES ('LM','No captions.','approved','model','m1','m1','shot_video')").run();
  db.prepare("INSERT INTO lesson (id,text,status,scope_kind,scope_id,model_id,card_kind) VALUES ('LP','Proposed.','proposed','model','m1','m1','shot_video')").run();
  db.prepare("INSERT INTO lesson (id,text,status) VALUES ('LF','Film wide.','approved')").run();
  app = new Database(':memory:');
  load(app, resolve(__dirname, '../../../../../migrations/app'));
});
afterEach(() => {
  db.close();
  app.close();
});

const appDb = () => ({ orm: drizzle(app, { schema: appSchema }) });
const ctx = () => {
  const open = { events: { emit: (e: unknown[]) => void emitted.push(...e) }, root: '/x', readOnly: false, db: { sqlite: db }, tx: <T>(fn: (t: { sqlite: typeof db }) => T) => db.transaction(() => fn({ sqlite: db }))() };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 9, projectId: 'p', engine: { get: (k: string) => (k === 'appDb' ? appDb() : projects) } as unknown as EngineContext } as never;
};
const rows = () => app.prepare('SELECT * FROM model_lesson').all() as Record<string, unknown>[];

describe('lesson.promoteToApp', () => {
  it('is discovered, with meta', () => {
    expect(discoverCommands().get('lesson.promoteToApp')?.stream).toBe('project');
    expect(meta.spend).toBe('none');
  });
  it('creates one app row, and a repeat answers the same id', async () => {
    const a = (await promote.handle(ctx(), { lessonId: 'LM' })) as { modelLessonId: string };
    const b = (await promote.handle(ctx(), { lessonId: 'LM' })) as { modelLessonId: string };
    expect(b).toEqual(a);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ id: a.modelLessonId, model_id: 'm1', text: 'No captions.', source_project_id: 'p', source_lesson_id: 'LM', enabled: 1 });
    expect(enabledModelLessons(appDb(), 'm1')).toEqual([{ id: a.modelLessonId, text: 'No captions.' }]);
    expect(enabledModelLessons(appDb(), 'm2')).toEqual([]);
  });
  it('refuses a proposed, a film-scoped and an unknown lesson', () => {
    for (const id of ['LP', 'LF', 'nope']) expect(() => promote.handle(ctx(), { lessonId: id })).toThrow();
    expect(rows()).toEqual([]);
  });
});

describe('lesson.setUseAppLessons', () => {
  it('stores settings.lessons.useAppLessons and keeps other settings', async () => {
    db.prepare("UPDATE project SET settings_json = '{\"timelineFps\":24}'").run();
    await setUse.handle(ctx(), { enabled: true });
    expect(JSON.parse((db.prepare('SELECT settings_json s FROM project').get() as { s: string }).s)).toEqual({ timelineFps: 24, lessons: { useAppLessons: true } });
    await setUse.handle(ctx(), { enabled: false });
    expect(JSON.parse((db.prepare('SELECT settings_json s FROM project').get() as { s: string }).s).lessons.useAppLessons).toBe(false);
    expect(emitted).toHaveLength(2);
  });
});
