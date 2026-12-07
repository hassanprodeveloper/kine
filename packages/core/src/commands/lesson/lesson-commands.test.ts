// lesson.approve / dismiss / setEnabled / update (DL-100 (2), S21-T04): every status transition, id kept, word cap.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LessonUpdatePayloadSchema } from '@kine/schema';
import type { EngineContext } from '../../modules';
import { discoverCommands } from '../registry';
import { command as approve } from './approve';
import { command as dismiss } from './dismiss';
import { command as setEnabled } from './set-enabled';
import { command as update } from './update';

const DIR = resolve(__dirname, '../../../../../migrations/project');
let db: InstanceType<typeof Database>;
beforeEach(() => {
  emitted.length = 0;
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO lesson (id,text,status) VALUES ('L1','Keep it red.','proposed')").run();
});
afterEach(() => db.close());

const emitted: { type: string; entityId: string; data: unknown }[] = [];
const ctx = () => {
  const open = { events: { emit: (e: typeof emitted) => void emitted.push(...e) }, root: '/x', readOnly: false, db: { sqlite: db }, tx: <T>(fn: (t: { sqlite: typeof db }) => T) => db.transaction(() => fn({ sqlite: db }))() };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  return { client: { id: 'c', permissions: [] }, now: 9, projectId: 'p', engine: { get: () => projects } as unknown as EngineContext } as never;
};
const status = (id = 'L1') => (db.prepare('SELECT status FROM lesson WHERE id = ?').get(id) as { status: string }).status;

describe('lesson commands', () => {
  it('are discovered on the project stream', () => {
    for (const t of ['lesson.approve', 'lesson.dismiss', 'lesson.setEnabled', 'lesson.update']) expect(discoverCommands().get(t)?.stream).toBe('project');
  });

  it('proposed -> approved', async () => {
    expect(await approve.handle(ctx(), { lessonId: 'L1' })).toEqual({ lessonId: 'L1' });
    expect(status()).toBe('approved');
    expect((db.prepare('SELECT updated_at u FROM lesson').get() as { u: number }).u).toBe(9);
  });

  it('proposed -> dismissed, and a dismissed lesson cannot be approved', async () => {
    await dismiss.handle(ctx(), { lessonId: 'L1' });
    expect(status()).toBe('dismissed');
    await expect(Promise.resolve().then(() => approve.handle(ctx(), { lessonId: 'L1' }))).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });

  it('approved -> retired -> approved via setEnabled', async () => {
    await approve.handle(ctx(), { lessonId: 'L1' });
    await setEnabled.handle(ctx(), { lessonId: 'L1', enabled: false });
    expect(status()).toBe('retired');
    await setEnabled.handle(ctx(), { lessonId: 'L1', enabled: true });
    expect(status()).toBe('approved');
  });

  it('rejects setEnabled from the wrong status and unknown ids', async () => {
    expect(() => setEnabled.handle(ctx(), { lessonId: 'L1', enabled: false })).toThrow();
    expect(() => approve.handle(ctx(), { lessonId: 'nope' })).toThrow();
    expect(() => update.handle(ctx(), { lessonId: 'nope', text: 'x' })).toThrow();
  });

  it('update keeps the id and status and checks the word cap', async () => {
    await approve.handle(ctx(), { lessonId: 'L1' });
    expect(await update.handle(ctx(), { lessonId: 'L1', text: 'Keep the coat red.' })).toEqual({ lessonId: 'L1' });
    expect(db.prepare('SELECT id, text, status FROM lesson').get()).toEqual({ id: 'L1', text: 'Keep the coat red.', status: 'approved' });
    const long = Array.from({ length: 26 }, () => 'w').join(' ');
    expect(LessonUpdatePayloadSchema.safeParse({ lessonId: '01ARZ3NDEKTSV4RRFFQ69G5FAV', text: long }).success).toBe(false);
  });

  it('every writer emits one lesson.upserted with the new status', async () => {
    await approve.handle(ctx(), { lessonId: 'L1' });
    await setEnabled.handle(ctx(), { lessonId: 'L1', enabled: false });
    await setEnabled.handle(ctx(), { lessonId: 'L1', enabled: true });
    await update.handle(ctx(), { lessonId: 'L1', text: 'Keep the coat red.' });
    db.prepare("INSERT INTO lesson (id,text,status) VALUES ('L2','Keep it blue.','proposed')").run();
    await dismiss.handle(ctx(), { lessonId: 'L2' });
    expect(emitted.map((e) => [e.type, e.entityId, (e.data as { status?: string }).status])).toEqual([
      ['lesson.upserted', 'L1', 'approved'], ['lesson.upserted', 'L1', 'retired'], ['lesson.upserted', 'L1', 'approved'],
      ['lesson.upserted', 'L1', undefined], ['lesson.upserted', 'L2', 'dismissed'],
    ]);
    expect(emitted[3]!.data).toEqual({ text: 'Keep the coat red.', updated_at: 9 });
  });
});
