// V9-T06 (RV-06): the batch and its quote, read from a project database; nothing is written.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { batchQuote, fixRoundBatch } from './fix-round';

const DIR = resolve(__dirname, '../../../../migrations/project');
let db: InstanceType<typeof Database>;
const rec = (issueIds: string[], fixRound: unknown = null): string =>
  JSON.stringify({ review: { scores: { identity: 3, action: 3, camera: 3, look: 3, technical: 2 }, pass: false, summary: 's', issueIds, runId: 'r', reviewedAt: 1 }, qc: null, fixRound });

function shot(n: number, category: string, usage: string, opts: { reviewed?: boolean; selected?: boolean } = {}): void {
  const [sh, c, t, i] = [`sh${n}`, `c${n}`, `T${n}`, `i${n}`];
  db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json) VALUES (?,'s1',?,?,5,'m1','{}','{}')").run(sh, `a${n}`, `Sh${n}`);
  db.prepare("INSERT INTO card (id,node_id,kind,shot_id,current_take_id,selected_take_id) VALUES (?,'n1','shot_video',?,?,?)").run(c, sh, t, opts.selected === true ? t : null);
  db.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,usage_json,created_at,review_json) VALUES (?,?,1,'standard','m1','{\"prompt\":\"a\"}','ready',?,1,?)").run(t, c, usage, opts.reviewed === false ? null : rec([i]));
  db.prepare("INSERT INTO issue (id,take_id,card_kind,subject_ids_json,category,severity,source,created_at) VALUES (?,?,'shot_video','[]',?,'high','review',1)").run(i, t, category);
}

beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','F','f',1,1,1)").run();
  db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S1')").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1)").run();
});
afterEach(() => db.close());

describe('fixRoundBatch', () => {
  it('two prompt_edit shots are items, the model_change shot needs you; the quote is the sum of the two estimates', () => {
    shot(1, 'camera_motion', '{"total_tokens":100}');
    shot(2, 'text_or_watermark', '{"total_tokens":250}', { selected: true });
    shot(3, 'anatomy_artifact', '{"total_tokens":999}');
    const b = fixRoundBatch(db, 's1');
    expect(b.items).toEqual([{ takeId: 'T1', shotId: 'sh1', issueIds: ['i1'] }, { takeId: 'T2', shotId: 'sh2', issueIds: ['i2'] }]);
    expect(b.needsYou).toEqual([{ takeId: 'T3', shotId: 'sh3', rung: 'model_change' }]);
    expect(b.openRound).toBeNull();
    const q = batchQuote(db, b.items);
    expect(q).toMatchObject({ amount: 350, unit: 'credits', confidence: 'estimate' });
    expect(q.items).toEqual([{ label: 'credits', amount: 350, unit: 'credits', confidence: 'estimate' }]);
  });

  it('a shot without a stored review is left out; an empty batch quotes zero', () => {
    shot(1, 'camera_motion', '{}', { reviewed: false });
    const b = fixRoundBatch(db, 's1');
    expect(b.items).toEqual([]);
    expect(batchQuote(db, b.items)).toMatchObject({ amount: 0, confidence: 'exact', items: [] });
  });

  it('reports the open round while its takes are pending, and nothing once done', () => {
    shot(1, 'camera_motion', '{}');
    db.prepare("UPDATE take SET review_json = ? WHERE id = 'T1'").run(rec(['i1'], { roundId: 'R1', recheck: 'pending' }));
    expect(fixRoundBatch(db, 's1').openRound).toEqual({ roundId: 'R1', takeIds: ['T1'] });
    db.prepare("UPDATE take SET review_json = ? WHERE id = 'T1'").run(rec(['i1'], { roundId: 'R1', recheck: 'done' }));
    expect(fixRoundBatch(db, 's1').openRound).toBeNull();
  });

  it('usd and credits together make the total unknown, listed per unit', () => {
    shot(1, 'camera_motion', '{"credits":3,"cost_usd":0.5}');
    const q = batchQuote(db, fixRoundBatch(db, 's1').items);
    expect(q).toMatchObject({ amount: null, confidence: 'unknown' });
    expect(q.items.map((x) => [x.unit, x.amount])).toEqual([['credits', 3], ['usd', 0.5]]);
  });
});
