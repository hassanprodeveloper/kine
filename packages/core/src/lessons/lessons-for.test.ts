// DL-100 (4): which approved lessons a generation receives.
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { lessonsFor, LESSON_MAX_COUNT, LESSON_MAX_WORDS } from './lessons-for';

let db: Database.Database;
const add = (id: string, o: Partial<{ text: string; status: string; scope_kind: string; scope_id: string | null; model_id: string | null; card_kind: string | null; evidence: number; updated: number }> = {}): void => {
  db.prepare("INSERT INTO lesson (id, text, status, category, scope_kind, scope_id, model_id, card_kind, evidence_count, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(
    id, o.text ?? `text ${id}`, o.status ?? 'approved', 'composition', o.scope_kind ?? 'film', o.scope_id ?? null, o.model_id ?? null, o.card_kind ?? null, o.evidence ?? 1, o.updated ?? 1,
  );
};
const key = { filmId: 'f', subjectIds: ['s1'], lookIds: ['l1'], modelId: 'm1', cardKind: 'shot_video' };
const ids = (k = key): string[] => lessonsFor(db, k).map((l) => l.id);

beforeEach(() => {
  db = new Database(':memory:');
  db.exec('CREATE TABLE lesson (id TEXT PRIMARY KEY, text TEXT, status TEXT, category TEXT, scope_kind TEXT, scope_id TEXT, model_id TEXT, card_kind TEXT, evidence_count INTEGER, updated_at INTEGER)');
});

describe('lessonsFor', () => {
  it('returns approved lessons only', () => {
    add('a'); add('p', { status: 'proposed' }); add('r', { status: 'retired' });
    expect(ids()).toEqual(['a']);
  });
  it('a look lesson reaches only runs with that look', () => {
    add('lk', { scope_kind: 'look', scope_id: 'l1' });
    expect(ids()).toEqual(['lk']);
    expect(ids({ ...key, lookIds: ['l2'] })).toEqual([]);
  });
  it('a subject lesson reaches only runs with that subject', () => {
    add('sb', { scope_kind: 'subject', scope_id: 's1' });
    expect(ids({ ...key, subjectIds: [] })).toEqual([]);
    expect(ids()).toEqual(['sb']);
  });
  it('a model lesson reaches only that model and card kind', () => {
    add('md', { scope_kind: 'model', scope_id: 'm1', model_id: 'm1', card_kind: 'shot_video' });
    expect(ids()).toEqual(['md']);
    expect(ids({ ...key, modelId: 'm2' })).toEqual([]);
    expect(ids({ ...key, cardKind: 'sheet' })).toEqual([]);
  });
  it('ranks look > subject > model > film, then evidence, then recency', () => {
    add('film', { evidence: 9 });
    add('model', { scope_kind: 'model', scope_id: 'm1', model_id: 'm1', card_kind: 'shot_video' });
    add('subj', { scope_kind: 'subject', scope_id: 's1' });
    add('look', { scope_kind: 'look', scope_id: 'l1' });
    add('subj-more', { scope_kind: 'subject', scope_id: 's1', evidence: 3 });
    add('subj-new', { scope_kind: 'subject', scope_id: 's1', evidence: 3, updated: 5 });
    expect(ids()).toEqual(['look', 'subj-new', 'subj-more', 'subj', 'model']);
  });
  it('caps at 5 lessons with 8 matching', () => {
    for (let i = 0; i < 8; i++) add(`f${i}`, { evidence: i });
    expect(ids()).toHaveLength(LESSON_MAX_COUNT);
  });
  it('caps at about 150 words', () => {
    const long = Array.from({ length: 70 }, () => 'w').join(' ');
    add('a', { text: long, evidence: 3 }); add('b', { text: long, evidence: 2 }); add('c', { text: long, evidence: 1 });
    const out = lessonsFor(db, key);
    expect(out.map((l) => l.id)).toEqual(['a', 'b']);
    expect(out.reduce((n, l) => n + l.text.split(/\s+/).length, 0)).toBeLessThanOrEqual(LESSON_MAX_WORDS);
  });
});

describe('lessonsFor with app model lessons (PL-51)', () => {
  const app = [{ id: 'A1', text: 'app one' }, { id: 'A2', text: 'app two' }];
  it('joins after film model lessons and before whole-film ones', () => {
    add('f'); add('md', { scope_kind: 'model', scope_id: 'm1', model_id: 'm1', card_kind: 'shot_video' });
    expect(lessonsFor(db, key, app).map((l) => l.id)).toEqual(['md', 'A1', 'A2', 'f']);
  });
  it('still respects the cap of 5', () => {
    for (const n of ['a', 'b', 'c', 'd']) add(n);
    expect(lessonsFor(db, key, app)).toHaveLength(LESSON_MAX_COUNT);
  });
  it('still respects the word cap', () => {
    add('big', { text: Array.from({ length: LESSON_MAX_WORDS - 2 }, () => 'w').join(' ') });
    expect(lessonsFor(db, key, app).map((l) => l.id)).toEqual(['A1', 'A2']);
  });
});

