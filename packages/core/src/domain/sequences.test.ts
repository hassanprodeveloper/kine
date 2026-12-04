// DL-106 / DL-V5-T09: sequence membership helpers. Pure SQL over an in-memory project.db.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openProjectDb, type ProjectDb } from '../project/db';
import { REAL_PROJECT_MIGRATIONS } from '../project/__fixtures__/v2-db';
import { IMPLICIT_SEQUENCE_ID, recomputeSequenceStatus, renumberSequences, sequenceOfPlace, syncSequences } from './sequences';

let dir: string;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-seq-'));
  db = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const seq = (id: string, ord: number, status = 'draft'): void =>
  void db.sqlite.prepare("INSERT INTO sequence (id, project_id, ord, title, status) VALUES (?, 'p', ?, ?, ?)").run(id, ord, id, status);
const scene = (id: string, key: string, sequenceId: string, approved = false): void =>
  void db.sqlite
    .prepare('INSERT INTO scene (id, order_key, folder_name, sequence_id, approved_at) VALUES (?,?,?,?,?)')
    .run(id, key, `S_${id}`, sequenceId, approved ? 1 : null);
const rows = () => db.sqlite.prepare('SELECT id, ord, status FROM sequence ORDER BY id').all();

describe('sequences domain', () => {
  it('a fresh project has the implicit sequence, ord 0, draft', () => {
    expect(rows()).toEqual([{ id: IMPLICIT_SEQUENCE_ID, ord: 0, status: 'draft' }]);
  });

  it('sequenceOfPlace: the sequence of the scene before the place; the front takes the first scene; none gives implicit', () => {
    seq('B', 1);
    const list = [
      { id: 'a', sequence_id: IMPLICIT_SEQUENCE_ID },
      { id: 'b', sequence_id: 'B' },
    ];
    expect(sequenceOfPlace(list, 'a')).toBe(IMPLICIT_SEQUENCE_ID);
    expect(sequenceOfPlace(list, 'b')).toBe('B');
    expect(sequenceOfPlace(list, undefined)).toBe('B'); // the end
    expect(sequenceOfPlace(list, null)).toBe(IMPLICIT_SEQUENCE_ID); // the front
    expect(sequenceOfPlace([], undefined)).toBe(IMPLICIT_SEQUENCE_ID);
  });

  it('renumberSequences orders by the first scene, empty sequences last, and reports only changed rows', () => {
    seq('B', 5);
    seq('C', 1); // empty
    scene('s1', 'b', 'B');
    scene('s2', 'c', IMPLICIT_SEQUENCE_ID);
    expect(renumberSequences(db.sqlite)).toEqual([
      { id: 'B', ord: 0 },
      { id: IMPLICIT_SEQUENCE_ID, ord: 1 },
      { id: 'C', ord: 2 },
    ]);
    expect(renumberSequences(db.sqlite)).toEqual([]);
  });

  it('recomputeSequenceStatus: approved iff at least one scene and all approved', () => {
    seq('B', 1);
    scene('s1', 'a', IMPLICIT_SEQUENCE_ID, true);
    scene('s2', 'b', 'B', true);
    scene('s3', 'c', 'B');
    expect(recomputeSequenceStatus(db.sqlite)).toEqual([{ id: IMPLICIT_SEQUENCE_ID, status: 'approved' }]);
    db.sqlite.prepare("UPDATE scene SET approved_at = 1 WHERE id = 's3'").run();
    expect(recomputeSequenceStatus(db.sqlite)).toEqual([{ id: 'B', status: 'approved' }]);
    db.sqlite.prepare("UPDATE scene SET approved_at = NULL WHERE id = 's2'").run();
    expect(recomputeSequenceStatus(db.sqlite)).toEqual([{ id: 'B', status: 'draft' }]);
    db.sqlite.prepare("DELETE FROM scene WHERE sequence_id = 'B'").run();
    expect(recomputeSequenceStatus(db.sqlite)).toEqual([]); // empty and already draft
  });

  it('syncSequences merges ord and status changes into one event item per sequence', () => {
    seq('B', 9);
    scene('s1', 'a', 'B', true);
    scene('s2', 'b', IMPLICIT_SEQUENCE_ID);
    expect(syncSequences(db.sqlite)).toEqual([
      { type: 'sequence.upserted', entityId: 'B', data: { ord: 0, status: 'approved' } },
      { type: 'sequence.upserted', entityId: IMPLICIT_SEQUENCE_ID, data: { ord: 1 } },
    ]);
    expect(syncSequences(db.sqlite)).toEqual([]);
  });
});
