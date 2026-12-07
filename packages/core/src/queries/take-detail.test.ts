// take.detail (03 §4, 13 §6): the overlay's one data source. No URL, no absolute path, no key leaves the engine.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TakeDetailResultSchema, type TakeDetailResult } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './take-detail';

const SQL = readFileSync(resolve(__dirname, '../../../../migrations/project/0000_wide_violations.sql'), 'utf8').replaceAll('--> statement-breakpoint', '');
const ROOT = '/Users/someone/Kine Projects/rooftop';
const TAKE = '01JABCDEFGHJKMNPQRSTVWXYZ0';
const REL = 'scenes/S001_rooftop/SH01/takes/T01_std_720p_seedance-2-5.mp4';

const run = (c: Parameters<typeof query.handle>[0], p: { takeId: string }): TakeDetailResult => query.handle(c, p) as TakeDetailResult;

let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Rooftop Film','rooftop',1,1,1)").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1)").run();
  db.prepare("INSERT INTO card (id,node_id,kind) VALUES ('c1','n1','shot_video')").run();
});
afterEach(() => db.close());

function ctx(projectId: string | undefined = 'p') {
  const open = { root: ROOT, db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  // The manifest's param keys are all the query reads from the catalog.
  const catalog = { get: (id: string) => (id === 'seedance-2.5' ? { params: [{ key: 'resolution' }, { key: 'duration' }, { key: 'draft' }] } : undefined) };
  const engine = { get: (k: string) => (k === 'catalog' ? catalog : projects) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === undefined ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
}

function seedTake(over: { status?: string; output?: string | null; usage?: object | null } = {}): void {
  const request = { prompt: 'A fox runs across a rooftop', modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { resolution: '720p', duration: 5, referencePath: `${ROOT}/refs/fox.png`, callback: 'https://hooks.example.com/kine?token=abc', headers: { a: 1 }, notes: 'secret' }, relPath: REL };
  db.prepare('INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,output_asset_id,usage_json,created_at,finished_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    TAKE, 'c1', 1, 0, 'standard', 'seedance-2.5', 'byteplus', JSON.stringify(request), over.status ?? 'ready', over.output === undefined ? 'a1' : over.output,
    over.usage === undefined || over.usage === null ? null : JSON.stringify(over.usage), 100, 160_000,
  );
}
const asset = (id: string, role: string, rel: string, parent: string | null = null, state = 'ready'): void =>
  void db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,mime,created_at) VALUES (?,'video',?,?,?,'generated',?,'video/mp4',1)").run(id, role, rel, state, parent);

describe('take.detail', () => {
  it('is discovered by convention, on the project stream', () => {
    expect(discoverQueries().get('take.detail')?.stream).toBe('project');
  });

  it('returns the request, media, usage, display path and attempts with errors and job ids', () => {
    seedTake({ usage: { seconds: 5, link: 'https://cdn.example.com/x.mp4', nested: { n: 1 } } });
    asset('a1', 'take', REL);
    asset('a2', 'proxy', 'proxies/a1.mp4', 'a1');
    const err = { code: 'provider_error', message: 'Generation failed', retryable: true, at: 120 };
    db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,error_json,created_at,submitted_at,finished_at) VALUES ('at1',?,1,'user','failed',?,100,110,120)").run(TAKE, JSON.stringify(err));
    db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at,submitted_at,finished_at) VALUES ('at2',?,2,'user','ready',130,140,160000)").run(TAKE);
    db.prepare("INSERT INTO job (id,attempt_id,provider,model_id,idem_key,provider_job_id,mode,submit_started_at) VALUES ('j2','at2','byteplus','seedance-2.5','ik2','cgt-2026-abc','async',140)").run();

    const r = run(ctx(), { takeId: TAKE }) ;
    expect(TakeDetailResultSchema.parse(r)).toEqual(r);
    expect(r.take).toMatchObject({ id: TAKE, number: 1, kind: 'standard', modelId: 'seedance-2.5', provider: 'byteplus', status: 'ready', finishedAt: 160_000 });
    expect(r.request).toEqual({ prompt: 'A fox runs across a rooftop', durationSec: 5, settings: { resolution: '720p', duration: 5 } });
    expect(r.media).toEqual({ assetId: 'a1', kind: 'video', hasProxy: true });
    expect(r.usage).toEqual({ seconds: 5 });
    expect(r.file).toEqual({ displayPath: `Rooftop Film/${REL}` });
    expect(r.attempts.map((a) => [a.number, a.state, a.providerJobId])).toEqual([[1, 'failed', null], [2, 'ready', 'cgt-2026-abc']]);
    expect(r.attempts[0]?.error).toMatchObject({ code: 'provider_error', message: 'Generation failed', at: 120 });
    expect(r.attempts[1]?.error).toBeNull();
  });

  it('keeps only manifest param keys with primitive values, and numeric usage only', () => {
    seedTake({ usage: { seconds: 5, link: 'https://cdn.example.com/x.mp4', nested: { n: 1 } } });
    asset('a1', 'take', REL);
    const r = run(ctx(), { takeId: TAKE });
    expect(r.request.settings).toEqual({ resolution: '720p', duration: 5 });
    expect(r.usage).toEqual({ seconds: 5 });
    expect(TakeDetailResultSchema.safeParse({ ...r, request: { ...r.request, settings: { a: { b: 1 } } } }).success).toBe(false);
  });

  it('a manifest param whose string value carries a path or URL is scrubbed, and an unknown model keeps no settings', () => {
    seedTake();
    db.prepare("UPDATE take SET request_json = ? WHERE id = ?").run(JSON.stringify({ prompt: 'p', settings: { resolution: `see ${ROOT}/x and https://e.example/y` } }), TAKE);
    expect(run(ctx(), { takeId: TAKE }).request.settings).toEqual({ resolution: 'see <project>/x and <url>' });
    db.prepare("UPDATE take SET model_id = 'unknown-model' WHERE id = ?").run(TAKE);
    expect(run(ctx(), { takeId: TAKE }).request.settings).toEqual({});
  });

  it('leaks no absolute path, URL or key anywhere in the result (recursive guard)', () => {
    seedTake({ usage: { seconds: 5, link: 'https://cdn.example.com/x.mp4' } });
    asset('a1', 'take', REL);
    asset('a2', 'proxy', 'proxies/a1.mp4', 'a1');
    const err = {
      code: 'provider_error',
      message: `Download failed: https://cdn.example.com/out/x.mp4?sig=abc and ${ROOT}/scenes/x.mp4 and C:\\Users\\me\\x.mp4 Bearer abcdefghijklmnop sk-abcdefghijklmnopqrstuvwxyz`,
      providerMessage: `GET https://api.example.com/v3/tasks failed at \\\\server\\share\\x`,
      retryable: true,
      at: 120,
    };
    db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,error_json,created_at,submitted_at,finished_at) VALUES ('at1',?,1,'user','failed',?,100,110,120)").run(TAKE, JSON.stringify(err));
    const forbidden = [/^\//, /^[A-Za-z]:\\/, /^\\\\/, /:\/\//, /sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|Bearer\s+(?!<)\S|[A-Za-z0-9_-]{32,}/];
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (typeof v === 'object' && v !== null) {
        for (const [k, x] of Object.entries(v)) {
          strings.push(k);
          walk(x);
        }
      }
    };
    const result = run(ctx(), { takeId: TAKE });
    walk(result);
    expect(strings.length).toBeGreaterThan(20);
    // Embedded occurrences too, not only whole-string ones (an error message is a sentence).
    for (const str of strings) for (const re of forbidden) expect(str, `${re} in ${JSON.stringify(str)}`).not.toMatch(re);
    expect(JSON.stringify(result)).not.toMatch(/(^|[\s"'(])\/Users\/|[A-Za-z]:\\\\|:\/\//);
    expect(result.attempts[0]?.error?.message).toContain('Download failed: <url> and <project>/scenes/x.mp4 and <path>');
  });

  it('a take that is not ready has no media and still lists its attempts; the display path comes from the request', () => {
    seedTake({ status: 'generating', output: null });
    db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('at1',?,1,'user','generating',100)").run(TAKE);
    const r = run(ctx(), { takeId: TAKE });
    expect(r.media).toBeNull();
    expect(r.file).toEqual({ displayPath: `Rooftop Film/${REL}` });
    expect(r.attempts).toHaveLength(1);
  });

  it('a draft reports expiresAt and warns from day 12 after creation (04 §6)', () => {
    const DAY = 86_400_000;
    seedTake();
    db.prepare("UPDATE take SET kind = 'draft', created_at = 0").run();
    db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('at1',?,1,'user','ready',1)").run(TAKE);
    db.prepare("INSERT INTO job (id,attempt_id,provider,model_id,idem_key,provider_job_id,provider_expires_at,mode,submit_started_at) VALUES ('j1','at1','byteplus','seedance-2.5','ik','cgt-1',?,'async',1)").run(14 * DAY);
    const at = (now: number) => run({ ...ctx(), now }, { takeId: TAKE });
    expect(at(12 * DAY - 1)).toMatchObject({ expiresAt: 14 * DAY, expiryWarning: false });
    expect(at(12 * DAY)).toMatchObject({ expiresAt: 14 * DAY, expiryWarning: true });
  });

  it('hasProxy is false without a ready proxy child', () => {
    seedTake();
    asset('a1', 'take', REL);
    asset('a2', 'proxy', 'proxies/a1.mp4', 'a1', 'pending');
    expect(run(ctx(), { takeId: TAKE }).media?.hasProxy).toBe(false);
  });

  it('an unknown take, or no open project, is invalid_request (Q-1-90)', () => {
    expect(() => run(ctx(), { takeId: '01JZZZZZZZZZZZZZZZZZZZZZZZ' })).toThrow(/unknown take/);
    expect(() => run(ctx(undefined), { takeId: TAKE })).toThrowError(expect.objectContaining({ kine: expect.objectContaining({ code: 'invalid_request' }) }));
    expect(query.payload.safeParse({ takeId: 'nope' }).success).toBe(false);
  });

  it('lessonsUsed: the lessons the run that wrote the prompt was given (S21-T07); empty when none', () => {
    db.exec('ALTER TABLE llm_run ADD COLUMN lessons_json TEXT');
    for (const col of ['scope_kind', 'scope_id', 'model_id', 'card_kind']) db.exec(`ALTER TABLE lesson ADD COLUMN ${col} TEXT`);
    db.prepare("INSERT INTO lesson (id,text,scope_kind,scope_id) VALUES ('L1','Keep the jacket red.','film',NULL)").run();
    db.prepare("INSERT INTO lesson (id,text,scope_kind,scope_id) VALUES ('L2','Hold the horizon level.','look','noir')").run();
    db.prepare("INSERT INTO llm_run (id,step,backend,status,started_at,lessons_json) VALUES ('R1','take.revise','b','done',1,?)").run(JSON.stringify(['L2', 'L1', 'gone']));
    seedTake();
    expect(run(ctx(), { takeId: TAKE }).lessonsUsed).toEqual([]);
    db.prepare('UPDATE take SET request_json = ? WHERE id = ?').run(JSON.stringify({ prompt: 'p', revise: { runId: 'R1' } }), TAKE);
    const r = run(ctx(), { takeId: TAKE });
    expect(TakeDetailResultSchema.parse(r)).toEqual(r);
    expect(r.lessonsUsed).toEqual([
      { id: 'L2', text: 'Hold the horizon level.', scope: 'look:noir' },
      { id: 'L1', text: 'Keep the jacket red.', scope: 'film' },
    ]);
  });
  it('review: null until a record part exists, then the stored record (V9-T02)', () => {
    seedTake();
    expect(run(ctx(), { takeId: TAKE }).review).toBeNull();
    const rec = {
      review: { scores: { identity: 4, action: 4, camera: 4, look: 4, technical: 4 }, pass: true, summary: 'ok', issueIds: [], runId: 'r1', reviewedAt: 5 },
      qc: null,
      fixRound: null,
    };
    db.prepare('UPDATE take SET review_json = ? WHERE id = ?').run(JSON.stringify(rec), TAKE);
    const r = run(ctx(), { takeId: TAKE });
    expect(TakeDetailResultSchema.parse(r)).toEqual(r);
    expect(r.review).toEqual(rec);
  });

  it('returns endState: null when unset and the stored end state when set (V8-T03)', () => {
    db.exec('ALTER TABLE take ADD end_state_json TEXT');
    seedTake();
    expect(run(ctx(), { takeId: TAKE }).endState).toBeNull();
    const es = { pose: 'standing', position: 'by the door', light: 'warm', props: ['cup'], source: 'user' };
    db.prepare('UPDATE take SET end_state_json = ? WHERE id = ?').run(JSON.stringify(es), TAKE);
    const r = run(ctx(), { takeId: TAKE });
    expect(r.endState).toEqual(es);
    expect(TakeDetailResultSchema.parse(r)).toEqual(r);
  });
});
