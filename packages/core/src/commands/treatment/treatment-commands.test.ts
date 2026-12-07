// treatment.update + treatment.get (V5-T02): file + stage row, one stage.updated, video-type switch marks needs_review.
import { describe, expect, it } from 'vitest';
import { commandSchemas, type Treatment } from '@kine/schema';
import { bootLlm, useTempDir, type Result } from '../llm-boot.testlib';
import { discoverCommands } from '../registry';
import { meta } from './update';
import { meta as writeMeta } from './write';

useTempDir('kine-treatment-');
const st = { name: 'n', outline: 'o', reason: 'r' };
const t: Treatment = {
  structures: [st, st, st], chosenIndex: 2, chosenReason: 'c', logline: 'l', subject: 's', goal: 'g', openingQuestion: 'q',
  arc: { setup: 'a', turn: 'b', ending: 'c' }, endingAnswer: 'e', benchmark: null, shotList: [{ shot: 'wide', reason: 'place', beatIndex: 0 }], beats: [{ kind: 'hook', atSec: 0, text: 'x' }],
};
const stages = (r: Awaited<ReturnType<typeof bootLlm>>) => r.sql.prepare('SELECT subject_type AS t, stage, status, reason FROM stage_record WHERE stage = ?').all('treatment');

describe('treatment.update / treatment.get', () => {
  it('registers with safe meta', () => {
    expect(discoverCommands().get('treatment.update')?.stream).toBe('project');
    expect(commandSchemas['treatment.update']).toBeDefined();
    expect(meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('get is null first; update writes the file, a draft stage row and one stage.updated; get returns it', async () => {
    const r = await bootLlm([], null);
    const get = async () => ((await r.query('treatment.get', {})) as Extract<Result, { ok: true }>).data;
    expect(await get()).toBeNull();
    const before = (r.sql.prepare("SELECT COUNT(*) n FROM event WHERE type = 'stage.updated'").get() as { n: number }).n;
    const res = (await r.call('treatment.update', { treatment: t })) as Extract<Result, { ok: true }>;
    expect(res.ok).toBe(true);
    const { updatedAt } = res.data as { updatedAt: number };
    expect(await get()).toEqual({ treatment: t, source: 'user', updatedAt });
    expect(stages(r)).toEqual([{ t: 'project', stage: 'treatment', status: 'draft', reason: null }]);
    const evs = r.sql.prepare("SELECT type FROM event WHERE type NOT LIKE 'command.%' ORDER BY rowid DESC LIMIT 1").all();
    expect(evs).toEqual([{ type: 'stage.updated' }]);
    expect((r.sql.prepare("SELECT COUNT(*) n FROM event WHERE type = 'stage.updated'").get() as { n: number }).n - before).toBe(1);
  });

  it('refuses an invalid treatment and writes nothing', async () => {
    const r = await bootLlm([], null);
    expect((await r.call('treatment.update', { treatment: { ...t, chosenIndex: 3 } })).ok).toBe(false);
    expect(await ((r.query('treatment.get', {}))).then((x) => (x as Extract<Result, { ok: true }>).data)).toBeNull();
    expect(stages(r)).toEqual([]);
  });

  it('project.setVideoType to another type marks project:treatment needs_review and nothing else new', async () => {
    const r = await bootLlm([], null);
    await r.call('treatment.update', { treatment: t });
    const cur = (r.sql.prepare('SELECT video_type v FROM project').get() as { v: string }).v;
    const next = cur === 'music_video' ? 'short_film' : 'music_video';
    const all = () => r.sql.prepare('SELECT subject_type t, stage, status FROM stage_record ORDER BY stage, subject_id').all();
    const before = all();
    expect((await r.call('project.setVideoType', { videoType: next })).ok).toBe(true);
    const after = all() as { t: string; stage: string; status: string }[];
    expect(after.find((s) => s.stage === 'treatment')?.status).toBe('needs_review');
    expect(after.filter((s) => s.stage !== 'treatment' && s.stage !== 'plan')).toEqual((before as typeof after).filter((s) => s.stage !== 'treatment' && s.stage !== 'plan'));
  });
});

describe('treatment.write', () => {
  const fileOf = (r: Awaited<ReturnType<typeof bootLlm>>) => r.query('treatment.get', {}).then((x) => (x as Extract<Result, { ok: true }>).data);
  const idea = (r: Awaited<ReturnType<typeof bootLlm>>) => r.call('idea.update', { premise: { premise: 'A fox finds a door.' } });
  const sentUser = (r: Awaited<ReturnType<typeof bootLlm>>) => JSON.stringify(r.backend.calls);

  it('registers with safe meta', () => {
    expect(discoverCommands().get('treatment.write')?.stream).toBe('project');
    expect(writeMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('no_source: starts no run', async () => {
    const r = await bootLlm([{ kind: 'ok', output: { treatment: t } }], null);
    const res = await r.call('treatment.write', {});
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).toContain('no_source:');
    expect(r.sql.prepare('SELECT COUNT(*) n FROM llm_run').get()).toEqual({ n: 0 });
  });

  it('stores a validated treatment, one llm_run and a draft stage row; context holds idea and script', async () => {
    const r = await bootLlm([{ kind: 'ok', output: { treatment: t } }], null);
    await idea(r);
    await r.call('script.paste', { text: 'INT. ROOF - DAY\nA fox waits.' });
    const res = (await r.call('treatment.write', {})) as Extract<Result, { ok: true }>;
    expect(res.ok).toBe(true);
    expect((res.data as { runId: string }).runId).toBeTruthy();
    expect(await fileOf(r)).toMatchObject({ source: 'llm', treatment: t });
    expect(r.sql.prepare("SELECT COUNT(*) n FROM llm_run WHERE step = 'treatment.write'").get()).toEqual({ n: 1 });
    expect(stages(r)).toEqual([{ t: 'project', stage: 'treatment', status: 'draft', reason: null }]);
    const sent = sentUser(r);
    expect(sent).toContain('A fox finds a door.');
    expect(sent).toContain('A fox waits.');
  });

  it('a script alone is a source', async () => {
    const r = await bootLlm([{ kind: 'ok', output: { treatment: t } }], null);
    await r.call('script.paste', { text: 'A fox waits.' });
    expect(((await r.call('treatment.write', {})) as Extract<Result, { ok: true }>).ok).toBe(true);
  });

  it('a backend failure leaves the previous file untouched', async () => {
    const r = await bootLlm([{ kind: 'error', error: { code: 'llm_signed_out', message: 'x', retryable: false, at: 1 } as never }], null);
    await idea(r);
    await r.call('treatment.update', { treatment: { ...t, logline: 'KEEP' } });
    const before = await fileOf(r);
    expect((await r.call('treatment.write', {})).ok).toBe(false);
    expect(await fileOf(r)).toEqual(before);
  });
});
