import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { QcReport, TakeReview } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openProjectDb, type ProjectDb } from '../project/db';
import { readReviewRecord, writeReviewRecord } from './record';

const migrations = resolve(__dirname, '../../../../migrations/project');
let dir: string;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-review-'));
  db = openProjectDb(dir, { migrationsFolder: migrations });
  db.sqlite.prepare("INSERT INTO project (id, name, slug, schema_version, settings_json, style_json, created_at, updated_at) VALUES ('p','S','_studio',1,'{}','{}',1,1)").run();
  db.sqlite.prepare("INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at) VALUES ('n1','studio','studio',NULL,'studio','ready','none',0,0,1,1)").run();
  db.sqlite.prepare("INSERT INTO card (id, node_id, kind, take_count) VALUES ('c1','n1','studio',0)").run();
  db.sqlite.prepare("INSERT INTO take (id, card_id, number, variant_index, kind, request_json, status, created_at) VALUES ('t1','c1',1,0,'draft','{}','ready',1)").run();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const review: TakeReview = { scores: { identity: 4, action: 4, camera: 4, look: 4, technical: 4 }, pass: true, summary: 's', issueIds: [], runId: 'r', reviewedAt: 5 };
const qc: QcReport = { findings: [], measured: { durationMs: 1000, hasAudio: false, integratedLufs: null }, contactSheet: null, strips: [], ranAt: 6 };
const setRaw = (v: string | null) => db.sqlite.prepare("UPDATE take SET review_json = ? WHERE id = 't1'").run(v);

describe('review record', () => {
  it('reads NULL and invalid JSON as empty without rewriting', () => {
    expect(readReviewRecord(db.sqlite, 't1')).toEqual({ review: null, qc: null, fixRound: null });
    setRaw('not json');
    expect(readReviewRecord(db.sqlite, 't1').review).toBeNull();
    expect((db.sqlite.prepare("SELECT review_json AS j FROM take WHERE id='t1'").get() as { j: string }).j).toBe('not json');
  });
  it('round-trips and merges', () => {
    expect(writeReviewRecord(db.sqlite, 't1', { review }).review).toEqual(review);
    writeReviewRecord(db.sqlite, 't1', { qc });
    expect(readReviewRecord(db.sqlite, 't1')).toEqual({ review, qc, fixRound: null });
    writeReviewRecord(db.sqlite, 't1', { review: null });
    expect(readReviewRecord(db.sqlite, 't1')).toEqual({ review: null, qc, fixRound: null });
  });
  it('rejects an unknown take', () => {
    expect(() => writeReviewRecord(db.sqlite, 'nope', { qc })).toThrow(/not found/);
  });
});
