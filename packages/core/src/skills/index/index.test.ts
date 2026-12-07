import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import type { FoundSkill } from '../sources/types.js';
import { counts, effectiveRelevance, listIndex, setOverride, syncIndex, type Override, type Relevance } from './index.js';

let dir: string;
let db: AppDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-skidx-'));
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../../migrations') });
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const skill = (n: string, sha = `sha-${n}`): FoundSkill => ({ id: `id-${n}`, realPath: `/p/${n}`, name: n, description: `d ${n}`, plugin: null, sha256: sha, mtime: '2026-01-01T00:00:00.000Z' });
const set = (id: string, sql: string) => db.sqlite.prepare(`UPDATE skill_index SET ${sql} WHERE id = ?`).run(id);

describe('skill index', () => {
  it('first sync inserts pending rows ordered by name', () => {
    syncIndex(db, 's', [skill('c'), skill('a'), skill('b')], 1);
    expect(listIndex(db).map((r) => [r.name, r.relevance])).toEqual([['a', 'pending'], ['b', 'pending'], ['c', 'pending']]);
  });
  it('a changed sha re-pends only that row, clears reason, keeps override', () => {
    syncIndex(db, 's', [skill('a'), skill('b'), skill('c')], 1);
    set('id-a', "relevance='relevant', reason='r', override='hide', triaged_sha='sha-a', triaged_at='t'");
    set('id-b', "relevance='relevant', reason='r'");
    syncIndex(db, 's', [skill('a', 'new'), skill('b'), skill('c')], 2);
    const rows = Object.fromEntries(listIndex(db).map((r) => [r.name, r]));
    expect(rows.a).toMatchObject({ relevance: 'pending', reason: null, override: 'hide', triagedSha: 'sha-a', triagedAt: 't', sha256: 'new' });
    expect(rows.b).toMatchObject({ relevance: 'relevant', reason: 'r' });
  });
  it('a skill missing from the next ok scan is removed; other sources are untouched', () => {
    syncIndex(db, 's', [skill('a'), skill('b')], 1);
    syncIndex(db, 'other', [skill('z')], 1);
    syncIndex(db, 's', [skill('a')], 2);
    expect(listIndex(db).map((r) => r.name)).toEqual(['a', 'z']);
  });
  it('effectiveRelevance covers 3 x 3', () => {
    const rel: Relevance[] = ['pending', 'relevant', 'hidden'];
    const ov: (Override | null)[] = [null, 'show', 'hide'];
    for (const relevance of rel)
      for (const override of ov) expect(effectiveRelevance({ relevance, override })).toBe(override === 'show' ? 'relevant' : override === 'hide' ? 'hidden' : relevance);
  });
  it('counts use effective values; setOverride reports unknown ids', () => {
    syncIndex(db, 's', [skill('a'), skill('b'), skill('c')], 1);
    set('id-b', "relevance='relevant'");
    expect(setOverride(db, 'id-c', 'show')).toBe(true);
    expect(setOverride(db, 'nope', 'show')).toBe(false);
    expect(counts(db)).toEqual({ relevant: 2, hidden: 0, pending: 1 });
  });
});
