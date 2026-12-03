import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openProjectDb } from '../project/db';
import { countRunningAcross, countRunningAttempts } from './tracker-activity';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function projectDb(states: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'kine-activity-'));
  dirs.push(dir);
  const db = openProjectDb(dir, { migrationsFolder: resolve(__dirname, '../../../../migrations/project') });
  db.sqlite.pragma('foreign_keys = OFF');
  db.sqlite.prepare("INSERT INTO take (id, card_id, number, kind, provider, request_json, status, created_at) VALUES ('t', 'c', 1, 'draft', 'byteplus', '{}', 'generating', 1)").run();
  states.forEach((s, i) => db.sqlite.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?, 't', ?, 'user', ?, 1)").run(`a${i}`, i + 1, s));
  return db;
}

describe('countRunningAttempts (U40)', () => {
  it('counts submitting, generating and downloading only', () => {
    const db = projectDb(['submitting', 'generating', 'downloading', 'waiting', 'ready', 'failed', 'paused']);
    expect(countRunningAttempts(db.sqlite)).toBe(3);
  });
  it('is 0 with no attempts', () => {
    expect(countRunningAttempts(projectDb([]).sqlite)).toBe(0);
  });
  it('sums across two open projects (a project and the studio library)', () => {
    const a = projectDb(['generating', 'ready']);
    const b = projectDb(['submitting', 'downloading', 'failed']);
    expect(countRunningAcross([a.sqlite, b.sqlite])).toBe(3);
    expect(countRunningAcross([])).toBe(0);
  });
});
