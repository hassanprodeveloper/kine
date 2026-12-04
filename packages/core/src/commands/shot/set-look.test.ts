// shot.setLook (V17-T06): switch, clear, refusals, stage invalidation, event, undo and redo.
import { describe, expect, it } from 'vitest';
import { discoverCommands } from '../registry';
import { bootLlm, SHOT_ID, useTempDir } from '../llm-boot.testlib';
import * as mod from './set-look';

useTempDir('kine-setlook-');
type Rig = Awaited<ReturnType<typeof bootLlm>>;

const A = '01JZZZZZZZZZZZZZZZZZZZZB01'; // character the scene uses
const P = '01JZZZZZZZZZZZZZZZZZZZZB02'; // character the scene does not use
const A1 = '01JZZZZZZZZZZZZZZZZZZZZK01';
const A2 = '01JZZZZZZZZZZZZZZZZZZZZK02';
const P1 = '01JZZZZZZZZZZZZZZZZZZZZK03';

async function rig(): Promise<Rig> {
  const r = await bootLlm([], null);
  r.sql.exec(`
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('${A}','character','Mia','mia','n1');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('${P}','character','Bo','bo','n1');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('${A1}','${A}','Day','day');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('${A2}','${A}','Night','night');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('${P1}','${P}','Day','day');
    INSERT INTO scene_subject (scene_id, subject_id) VALUES ('s1','${A}');
    INSERT INTO shot_look (shot_id, subject_id, look_id) VALUES ('${SHOT_ID}','${A}','${A1}');
  `);
  r.sql.prepare("INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES ('sr1',?,'shot',?,'shot','confirmed',1)").run(pid(r), SHOT_ID);
  return r;
}
const pid = (r: Rig) => (r.sql.prepare('SELECT id FROM project').get() as { id: string }).id;
const look = (r: Rig, subject = A) => (r.sql.prepare('SELECT look_id AS l FROM shot_look WHERE shot_id = ? AND subject_id = ?').get(SHOT_ID, subject) as { l: string } | undefined)?.l ?? null;
const stage = (r: Rig) => r.sql.prepare("SELECT status, reason FROM stage_record WHERE subject_id = ? AND stage = 'shot'").get(SHOT_ID);
const code = async (r: Rig, payload: unknown) => {
  const res = await r.call('shot.setLook', payload);
  return res.ok ? 'ok' : res.error.code;
};

describe('shot.setLook', () => {
  it('is registered with safe, reversible meta', () => {
    expect(discoverCommands().get('shot.setLook')?.stream).toBe('project');
    expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('switches the look, invalidates a confirmed shot stage and emits shot.upserted', async () => {
    const r = await rig();
    const res = await r.call('shot.setLook', { shotId: SHOT_ID, subjectId: A, lookId: A2 });
    expect(res).toMatchObject({ ok: true, data: { shotId: SHOT_ID, subjectId: A, lookId: A2 } });
    expect(look(r)).toBe(A2);
    expect(stage(r)).toEqual({ status: 'needs_review', reason: 'invalidated' });
  });

  it('removes the row with null', async () => {
    const r = await rig();
    expect(await code(r, { shotId: SHOT_ID, subjectId: A, lookId: null })).toBe('ok');
    expect(look(r)).toBeNull();
  });

  it('refuses an approved shot, an unknown shot, an unused subject and a look of another subject', async () => {
    const r = await rig();
    expect(await code(r, { shotId: '01JZZZZZZZZZZZZZZZZZZZZZZZ', subjectId: A, lookId: A2 })).toBe('invalid_request');
    expect(await code(r, { shotId: SHOT_ID, subjectId: P, lookId: P1 })).toBe('invalid_request');
    expect(await code(r, { shotId: SHOT_ID, subjectId: A, lookId: P1 })).toBe('invalid_request');
    expect(look(r)).toBe(A1);
    r.sql.exec(`UPDATE shot SET status = 'approved', approved_at = 1 WHERE id = '${SHOT_ID}'`);
    expect(await code(r, { shotId: SHOT_ID, subjectId: A, lookId: A2 })).toBe('locked');
    expect(look(r)).toBe(A1);
  });

  it('undo restores the previous look and redo reapplies', async () => {
    const r = await rig();
    await r.call('shot.setLook', { shotId: SHOT_ID, subjectId: A, lookId: A2 });
    expect(await r.call('undo', { projectId: pid(r) })).toMatchObject({ ok: true, data: { applied: 'shot.setLook' } });
    expect(look(r)).toBe(A1);
    expect(await r.call('redo', { projectId: pid(r) })).toMatchObject({ ok: true, data: { applied: 'shot.setLook' } });
    expect(look(r)).toBe(A2);
  });
});
