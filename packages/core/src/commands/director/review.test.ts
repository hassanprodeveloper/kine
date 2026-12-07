// director.review (V12-T05): context content, the fake-backend run, nothing changes but the llm_run; director.lastReview.
import { describe, expect, it } from 'vitest';
import type { DirectorReviewOutput } from '@kine/schema';
import { step } from '../../llm/steps/director-review';
import { bootLlm, useTempDir, type Result } from '../llm-boot.testlib';
import { discoverCommands } from '../registry';
import { buildDirectorReviewInput } from './review';

useTempDir('kine-dirreview-');
const review: DirectorReviewOutput = { summary: 'Solid.', fixes: [{ area: 'sound', target: { kind: 'scene', id: 's1' }, problem: 'No ambience', fix: 'Add wind', severity: 'major' }] };
const plan = { intent: 'Ana reaches the roof.', coverage: [{ purpose: 'p', framing: 'wide', camera: { kind: 'static' }, reason: 'r' }], signatureShot: null, moveVariety: '' };
const sound = { ambience: 'Wind', foley: [], music: { state: 'hold', note: '' }, entries: [], silences: [], transitions: [], isTurn: false };
const takeReview = { review: { scores: { identity: 1, action: 1, camera: 1, look: 1, technical: 1 }, pass: false, summary: 's', issueIds: [], runId: 'r', reviewedAt: 1 }, qc: null, fixRound: null };

async function rig(script: Parameters<typeof bootLlm>[0] = [{ kind: 'ok', output: review }]) {
  const r = await bootLlm(script, null);
  r.sql.exec("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('ns','scenes','film','scenes:x','ready','none',1,1)");
  r.sql.prepare("UPDATE scene SET slugline = 'INT. ROOF - DAY', summary = ?, text = 'SECRET-SCRIPT-TEXT', plan_json = ?, sound_json = ? WHERE id = 's1'").run('x'.repeat(400), JSON.stringify(plan), JSON.stringify(sound));
  r.sql.prepare("UPDATE take SET review_json = ? WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZT1'").run(JSON.stringify(takeReview));
  r.sql.exec("INSERT INTO scene (id,order_key,folder_name,slugline) VALUES ('s2','b','S2','INT. HALL - NIGHT'),('s3','c','S3',NULL)");
  return r;
}
const snapshot = (r: Awaited<ReturnType<typeof rig>>) => ['scene', 'shot', 'take', 'card', 'credit_entry'].map((t) => (r.sql.prepare(`SELECT * FROM ${t}`).all()));

describe('director.review', () => {
  it('registers on the project stream', () => {
    expect(discoverCommands().get('director.review')?.stream).toBe('project');
  });

  it('context: scenes by order, plan, sound plan, failed count; no script text', async () => {
    const r = await rig();
    const input = buildDirectorReviewInput(r.sql, 'ns')!;
    expect(input.scenes.map((s) => s.sceneId)).toEqual(['s1', 's2', 's3']);
    expect(input.scenes[0]).toMatchObject({ planIntent: 'Ana reaches the roof.', sound: { ambience: 'Wind', musicState: 'hold', silenceCount: 0 }, failedReviewCount: 1 });
    expect(input.scenes[0]!.summary).toHaveLength(300);
    expect(input.scenes[1]).toMatchObject({ planIntent: null, sound: null, failedReviewCount: 0 });
    const u = (step.buildContext(input, { projectRoot: '/x' }) as { user: string }).user;
    expect(u).toContain('no plan');
    expect(u).toContain('no sound plan');
    expect(u).not.toContain('SECRET-SCRIPT-TEXT');
  });

  it('81 scenes send 80 and the note', async () => {
    const r = await rig();
    const ins = r.sql.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES (?,?,?)");
    for (let i = 0; i < 78; i++) ins.run(`x${i}`, `d${String(i).padStart(3, '0')}`, `F${i}`);
    const input = buildDirectorReviewInput(r.sql, 'ns')!;
    expect(input.sceneIds).toHaveLength(81);
    expect(input.scenes).toHaveLength(80);
    expect(input.scenesNotShown).toBe(1);
    expect((step.buildContext(input, { projectRoot: '/x' }) as { user: string }).user).toContain('1 more scenes not shown');
  });

  it('returns the review, writes one llm_run and changes no row', async () => {
    const r = await rig();
    const before = snapshot(r);
    const res = (await r.call('director.review', {})) as Extract<Result, { ok: true }>;
    expect(res.ok).toBe(true);
    const data = res.data as { runId: string; review: DirectorReviewOutput };
    expect(data.review).toEqual(review);
    expect(r.sql.prepare("SELECT COUNT(*) n FROM llm_run WHERE step = 'director.review'").get()).toEqual({ n: 1 });
    expect(snapshot(r)).toEqual(before);
  });

  it('refuses a film with no scenes before any run', async () => {
    const r = await rig();
    r.sql.exec('DELETE FROM take; DELETE FROM card; DELETE FROM shot_look; DELETE FROM shot; DELETE FROM scene');
    const res = await r.call('director.review', {});
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).toContain('no_scenes:');
    expect(r.sql.prepare('SELECT COUNT(*) n FROM llm_run').get()).toEqual({ n: 0 });
  });

  it('director.lastReview: null before, the review after; a failed run is skipped', async () => {
    const r = await rig();
    const last = async () => ((await r.query('director.lastReview', {})) as Extract<Result, { ok: true }>).data as { runId: string; review: DirectorReviewOutput; finishedAt: number } | null;
    expect(await last()).toBeNull();
    const res = (await r.call('director.review', {})) as Extract<Result, { ok: true }>;
    const runId = (res.data as { runId: string }).runId;
    expect((await last())?.runId).toBe(runId);
    expect((await last())?.review).toEqual(review);
    // a newer failed run and a newer succeeded run with an unreadable result are skipped
    r.sql.exec("INSERT INTO llm_run (id,step,backend,status,started_at,finished_at,result_rel_path) VALUES ('f1','director.review','b','failed',1,999999,'nope.json'),('f2','director.review','b','succeeded',1,999998,'bad.json')");
    expect((await last())?.runId).toBe(runId);
  });
});
