// studio.generate engine (S5-T07): node-first rows, refine order, lifecycle, H13 / H14.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ModelManifest } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openProjectDb, type ProjectDb } from '../project/db';
import { mapBytePlusError } from '../providers/byteplus/errors';
import { ATTEMPT_STATES } from '@kine/schema';
import { autoRetryAllowed, retryStep, STUDIO_DISPLAY_ORDER, STUDIO_ENGINE_ORDER, STUDIO_EXITS, submitStudio, type RunRefine } from './submit';

const migrations = resolve(__dirname, '../../../../migrations/project');
let dir: string;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-submit-'));
  db = openProjectDb(dir, { migrationsFolder: migrations });
  db.sqlite.prepare("INSERT INTO project (id, name, slug, schema_version, settings_json, style_json, created_at, updated_at) VALUES ('p','Studio','_studio',1,'{}','{}',1,1)").run();
  db.sqlite.prepare("INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at) VALUES ('n1','studio','studio',NULL,'studio','ready','none',0,0,1,1)").run();
  db.sqlite.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('a1','image','import','inputs/a1.png','ready','imported',1)").run();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const manifest = {
  id: 'seedream-5.0', displayName: 'Seedream', provider: 'byteplus', modality: 'image', params: [{ key: 'size', default: '2K' }],
  capabilities: { refs: { images: 4, videos: 0, audios: 0 }, frames: { first: false, last: false }, variants: { max: 3 }, prompt: { maxChars: 1000, refSyntax: 'none' }, negativePrompt: 'none' },
} as unknown as ModelManifest;

function rig() {
  const events: Array<{ type: string; data: Record<string, unknown> }> = [];
  const open = {
    db,
    events: { emit: (e: Array<{ type: string; data: Record<string, unknown> }>) => void events.push(...e) },
    tx: <T>(fn: (tx: { sqlite: ProjectDb['sqlite']; orm: unknown }) => T): T => db.sqlite.transaction(() => fn({ sqlite: db.sqlite, orm: db.orm }))() as T,
  };
  return { open: open as never, events };
}
const base = { modality: 'image' as const, modelId: manifest.id, prompt: 'a red fox', options: {}, references: [], refine: false };
const count = (t: string): number => (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number }).c;

describe('submitStudio', () => {
  it('writes submission, card, take and attempt before refinement starts, and holds the hand-off', async () => {
    const { open, events } = rig();
    let seen: Record<string, number> | undefined;
    let attemptEventsAtRefine = -1;
    const runRefine: RunRefine = async () => {
      seen = { s: count('studio_submission'), c: count('card'), t: count('take'), a: count('attempt') };
      attemptEventsAtRefine = events.filter((e) => e.type === 'attempt.updated').length;
      return { ok: true, runId: 'r1', output: { prompt: 'refined fox', charCount: 11 }, attempts: 1 };
    };
    const sub = submitStudio({ open, manifest, payload: { ...base, refine: true }, now: 10, emitCtx: {}, runRefine });
    expect(count('take')).toBe(1);
    expect(sub.takeIds).toHaveLength(1);
    await sub.done;
    expect(seen).toEqual({ s: 1, c: 1, t: 1, a: 1 });
    expect(attemptEventsAtRefine).toBe(0); // the tracker only hears of the attempt after refine
    expect(events.filter((e) => e.type === 'attempt.updated')).toHaveLength(1);
    const take = db.sqlite.prepare('SELECT request_json FROM take').get() as { request_json: string };
    expect(JSON.parse(take.request_json)).toMatchObject({ prompt: 'refined fox', settings: { size: '2K' }, assetRole: 'take', relPath: expect.stringMatching(/^generations\/\d{4}-\d{2}\/\w{8}_seedream-5-0\/T01_standard_2K\.png$/) });
    expect(db.sqlite.prepare('SELECT refine_state, refined_prompt, user_prompt, llm_run_id FROM studio_submission').get()).toEqual({ refine_state: 'done', refined_prompt: 'refined fox', user_prompt: 'a red fox', llm_run_id: 'r1' });
    expect((db.sqlite.prepare('SELECT state FROM attempt').get() as { state: string }).state).toBe('waiting');
  });

  it('without refine hands off immediately and keeps the raw prompt', async () => {
    const { open, events } = rig();
    const sub = submitStudio({ open, manifest, payload: base, now: 10, emitCtx: {} });
    expect(events.filter((e) => e.type === 'attempt.updated')).toHaveLength(1);
    await sub.done;
    expect((db.sqlite.prepare('SELECT refine_state FROM studio_submission').get() as { refine_state: string }).refine_state).toBe('skipped');
  });

  it('a failed or unavailable refine sends the raw prompt with a note', async () => {
    for (const runRefine of [undefined, (async () => { throw new Error('boom'); }) as RunRefine]) {
      const { open } = rig();
      const sub = submitStudio({ open, manifest, payload: { ...base, refine: true }, now: 10, emitCtx: {}, ...(runRefine ? { runRefine } : {}) });
      await sub.done;
    }
    const rows = db.sqlite.prepare('SELECT refine_state, refine_note FROM studio_submission ORDER BY rowid').all();
    expect(rows).toEqual([{ refine_state: 'skipped', refine_note: 'Claude unavailable' }, { refine_state: 'failed', refine_note: 'Refinement failed' }]);
    expect(count('attempt')).toBe(2);
  });

  it('a throwing hand-off fails the submission, its attempts and takes, and leaves nothing waiting (B-L7)', async () => {
    const { events } = rig();
    let n = 0;
    const open = {
      db,
      events: { emit: (e: Array<{ type: string; data: Record<string, unknown> }>) => { if (e.some((x) => x.type === 'attempt.updated') && n++ === 0) throw new Error('release blew up'); events.push(...e); } },
      tx: <T>(fn: (tx: { sqlite: ProjectDb['sqlite']; orm: unknown }) => T): T => db.sqlite.transaction(() => fn({ sqlite: db.sqlite, orm: db.orm }))() as T,
    } as never;
    const runRefine: RunRefine = async () => ({ ok: true, runId: 'r1', output: { prompt: 'x', charCount: 1 }, attempts: 1 });
    const sub = submitStudio({ open, manifest, payload: { ...base, refine: true }, now: 10, emitCtx: {}, runRefine });
    await sub.done;
    expect(db.sqlite.prepare('SELECT refine_state, refine_note FROM studio_submission').get()).toEqual({ refine_state: 'failed', refine_note: 'release blew up' });
    expect(db.sqlite.prepare('SELECT status FROM take').all()).toEqual([{ status: 'failed' }]);
    const a = db.sqlite.prepare('SELECT state, error_json FROM attempt').get() as { state: string; error_json: string };
    expect(a.state).toBe('failed');
    expect(JSON.parse(a.error_json)).toMatchObject({ code: 'internal', message: 'release blew up' });
    expect(db.sqlite.prepare("SELECT COUNT(*) AS c FROM attempt WHERE state IN ('waiting','queued')").get()).toEqual({ c: 0 });
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['studio.updated', 'attempt.updated', 'take.upserted']));
  });

  it('creates one take per output, capped by the model, and refuses a bad reference set', () => {
    const { open } = rig();
    const sub = submitStudio({ open, manifest, payload: { ...base, options: { count: 9 } }, now: 10, emitCtx: {} });
    expect(sub.takeIds).toHaveLength(3);
    expect(() => submitStudio({ open, manifest, payload: { ...base, references: [{ assetId: 'nope', role: 'reference' }] }, now: 10, emitCtx: {} })).toThrow();
    expect(() => submitStudio({ open, manifest, payload: { ...base, references: [{ assetId: 'a1', role: 'first_frame' }] }, now: 10, emitCtx: {} })).toThrow();
    expect(count('studio_submission')).toBe(1); // nothing half-written
  });

  it('lifecycle: display order (H8) differs from the engine order (04 §3) only in submitting/waiting', () => {
    expect([...STUDIO_DISPLAY_ORDER]).toEqual(['refining', 'submitting', 'waiting', 'generating', 'downloading', 'ready']);
    expect([...STUDIO_ENGINE_ORDER]).toEqual(['refining', 'waiting', 'submitting', 'generating', 'downloading', 'ready']);
    expect([...STUDIO_EXITS]).toEqual(['failed', 'paused', 'unknown']);
    for (const s of [...STUDIO_DISPLAY_ORDER.filter((x) => x !== 'refining'), ...STUDIO_EXITS]) expect(ATTEMPT_STATES).toContain(s);
  });
});

describe('retry rules', () => {
  it('H13: content-filter failures are not auto-retried; transient ones are', () => {
    const filtered = mapBytePlusError(400, { error: { code: 'InputTextSensitiveContentDetected', message: 'x' } }, 'after_send', 1);
    expect(filtered.code).toBe('content_rejected');
    expect(autoRetryAllowed(filtered)).toBe(false);
    expect(autoRetryAllowed(mapBytePlusError(502, undefined, 'after_send', 1))).toBe(true);
  });
  it('H14: unknown checks status before any resubmit', () => {
    expect(retryStep('unknown')).toBe('check_status');
    expect(retryStep('failed')).toBe('new_attempt');
    expect(retryStep('ready')).toBe('none');
  });
});
