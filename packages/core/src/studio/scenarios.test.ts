// Studio scenarios (16 §11; H7, H8, H9, H12, H15, H17) headless through the real library, engine and queries, with fake
// providers (manifest only), a fake refine step and a fake clock. "Restart" closes and reopens the app db, the project
// directories and the library service.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ModelManifest } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { command as favorite } from '../commands/studio/favorite';
import type { HandlerCtx } from '../commands/define';
import { StreamHub } from '../events/stream-hub';
import type { Clock, Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { query as history } from '../queries/studio-history';
import { recoverProject } from '../tracker/recover';
import { ensureStudioLibrary, type StudioLibraryDeps } from './library';
import { submitStudio, type RunRefine } from './submit';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let root: string;
let appDb: AppDb;
let svc: ProjectService;
let deps: StudioLibraryDeps;
let t = 5_000_000;
const clock: Clock = { now: () => t };

function boot(): string {
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => {} } as unknown as Timers;
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: root, resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock,
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 100, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
  deps = { appDb, projects: svc, clock, migrationsFolder: join(migrations, 'project') };
  return ensureStudioLibrary(deps, root);
}
function shutdown(): void {
  svc.closeAll();
  appDb.close();
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-scn-'));
  root = join(dir, 'p');
  t = 5_000_000;
});
afterEach(() => {
  shutdown();
  rmSync(dir, { recursive: true, force: true });
});

const image = {
  id: 'seedream-5.0', displayName: 'Seedream', provider: 'byteplus', modality: 'image', params: [{ key: 'size', default: '2K' }],
  capabilities: { refs: { images: 2, videos: 0, audios: 0 }, frames: { first: false, last: false }, variants: { max: 3 }, prompt: { maxChars: 1000, refSyntax: 'none' }, negativePrompt: 'none' },
} as unknown as ModelManifest;
const video = {
  id: 'seedance-2.5', displayName: 'Seedance', provider: 'byteplus', modality: 'video', params: [{ key: 'resolution', default: '720p' }],
  capabilities: { refs: { images: 2, videos: 0, audios: 0 }, frames: { first: true, last: false }, variants: { max: 1 }, prompt: { maxChars: 1000, refSyntax: 'none' }, negativePrompt: 'none' },
} as unknown as ModelManifest;

const send = (open: OpenProject, over: Record<string, unknown> = {}, manifest = image, runRefine?: RunRefine) => {
  t += 1000;
  const payload = { modality: manifest.modality, modelId: manifest.id, prompt: 'a red fox', options: {}, references: [], refine: false, ...over };
  return submitStudio({ open, manifest, payload: payload as never, now: t, emitCtx: {}, ...(runRefine ? { runRefine } : {}) });
};
const q = (open: OpenProject, sql: string): Record<string, unknown>[] => open.db.sqlite.prepare(sql).all() as Record<string, unknown>[];
const ctxFor = (id: string): HandlerCtx => ({ client: { id: 'c', permissions: [] }, now: t, engine: { get: () => svc }, projectId: id }) as unknown as HandlerCtx;
const hist = (id: string, p: { type?: 'all' | 'image' | 'video'; favorites?: boolean; limit?: number; cursor?: string } = {}) =>
  history.handle({ ...ctxFor(id) }, { type: 'all', favorites: false, limit: 50, ...p }) as { items: { takeId: string; favorite: boolean; modality: string }[]; total: number; nextCursor: string | null };

describe('H7 send: the card exists before work, the draft stays', () => {
  it('commits submission, card, take and a waiting attempt synchronously, and never touches prompt or references', async () => {
    const id = boot();
    const open = svc.current(id)!;
    open.tx((tx) => tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','import','inputs/a1.png','ready','imported',1)").run());
    const payload = { references: [{ assetId: 'a1', role: 'reference' }] };
    const sub = send(open, payload);
    expect(q(open, 'SELECT state FROM attempt')).toEqual([{ state: 'waiting' }]); // visible before `done`
    expect(hist(id).items.map((i) => i.takeId)).toEqual(sub.takeIds);
    await sub.done;
    expect(payload.references).toEqual([{ assetId: 'a1', role: 'reference' }]);
    expect(q(open, 'SELECT user_prompt FROM studio_submission')).toEqual([{ user_prompt: 'a red fox' }]);
  });
});

describe('H8 refine on / off', () => {
  it('on: the refined prompt is sent and the raw prompt kept; off: raw prompt, refine skipped', async () => {
    const id = boot();
    const open = svc.current(id)!;
    const refine: RunRefine = async () => ({ ok: true, runId: 'r1', output: { prompt: 'refined fox', charCount: 11 }, attempts: 1 }) as never;
    await send(open, { refine: true }, image, refine).done;
    await send(open, { refine: false }, image, refine).done;
    expect(q(open, 'SELECT refine_state, refined_prompt, user_prompt FROM studio_submission ORDER BY created_at')).toEqual([
      { refine_state: 'done', refined_prompt: 'refined fox', user_prompt: 'a red fox' },
      { refine_state: 'skipped', refined_prompt: null, user_prompt: 'a red fox' },
    ]);
    expect(hist(id).items).toHaveLength(2);
  });
});

describe('H9 refine fallback', () => {
  it('Claude signed out or a failing step sends the raw prompt, says so, and still creates the attempt', async () => {
    const id = boot();
    const open = svc.current(id)!;
    await send(open, { refine: true }).done; // no runner: signed out / unavailable
    await send(open, { refine: true }, image, async () => { throw new Error('timeout'); }).done;
    expect(q(open, 'SELECT refine_state, refine_note, refined_prompt FROM studio_submission ORDER BY created_at')).toEqual([
      { refine_state: 'skipped', refine_note: 'Claude unavailable', refined_prompt: null },
      { refine_state: 'failed', refine_note: 'Refinement failed', refined_prompt: null },
    ]);
    expect(q(open, 'SELECT state FROM attempt')).toEqual([{ state: 'waiting' }, { state: 'waiting' }]);
  });
});

describe('references and roles', () => {
  it('stores references with their roles; refuses unknown assets and roles the model lacks', () => {
    const id = boot();
    const open = svc.current(id)!;
    open.tx((tx) => {
      for (const a of ['a1', 'a2', 'a3']) tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES (?,'image','import',?,'ready','imported',1)").run(a, `inputs/${a}.png`);
    });
    const ok = send(open, { references: [{ assetId: 'a1', role: 'first_frame' }, { assetId: 'a2', role: 'reference' }] }, video);
    const req = JSON.parse((q(open, `SELECT request_json FROM take WHERE id = '${ok.takeIds[0]}'`)[0] as { request_json: string }).request_json) as { references: unknown };
    expect(req.references).toEqual([{ assetId: 'a1', role: 'first_frame' }, { assetId: 'a2', role: 'reference' }]);
    expect(() => send(open, { references: [{ assetId: 'a1', role: 'first_frame' }] }, image)).toThrow(); // Image mode: no frames
    expect(() => send(open, { references: [{ assetId: 'a1', role: 'reference' }, { assetId: 'a2', role: 'reference' }, { assetId: 'a3', role: 'reference' }] }, video)).toThrow(); // over the limit
    expect(() => send(open, { references: [{ assetId: 'nope', role: 'reference' }] })).toThrow();
    expect(q(open, 'SELECT COUNT(*) AS n FROM studio_submission')).toEqual([{ n: 1 }]);
  });
});

describe('H12 filters and favorites (H17 library)', () => {
  it('type filter and Favorites toggle combine; favorite survives a restart', () => {
    let id = boot();
    let open = svc.current(id)!;
    const a = send(open, {}, image).takeIds[0]!;
    const b = send(open, {}, video).takeIds[0]!;
    send(open, {}, image);
    favorite.handle(ctxFor(id), { takeId: a, favorite: true });
    favorite.handle(ctxFor(id), { takeId: b, favorite: true });
    expect(hist(id, { type: 'video' }).items.map((i) => i.takeId)).toEqual([b]);
    expect(hist(id, { type: 'image', favorites: true }).items.map((i) => i.takeId)).toEqual([a]);
    expect(hist(id, { favorites: true }).total).toBe(2);
    expect(hist(id).total).toBe(3);

    shutdown();
    id = boot();
    open = svc.current(id)!;
    expect(hist(id, { favorites: true }).items.map((i) => i.takeId)).toEqual([b, a]);
    expect(hist(id, { type: 'image' }).total).toBe(2);
  });
});

describe('H15 restart mid-generation resumes', () => {
  it('reopening the library keeps every card; in-flight attempts go back to the tracker, a lost submit becomes unknown and is re-held', async () => {
    let id = boot();
    let open = svc.current(id)!;
    const takes = [send(open).takeIds[0]!, send(open).takeIds[0]!, send(open).takeIds[0]!];
    const states = ['generating', 'submitting', 'waiting'];
    open.tx((tx) => {
      takes.forEach((tk, i) => {
        tx.sqlite.prepare('UPDATE attempt SET state = ? WHERE take_id = ?').run(states[i], tk);
        tx.sqlite.prepare('UPDATE take SET status = ? WHERE id = ?').run(states[i], tk);
      });
    });
    shutdown(); // the app closes mid-generation
    id = boot(); // reopen: library and project directories
    open = svc.current(id)!;
    expect(hist(id).total).toBe(3);

    const held: string[] = [];
    await recoverProject({
      project: open,
      now: clock.now,
      random: () => 0.5,
      adapterFor: () => undefined,
      tracker: { hold: (_p: string, attemptId: string) => (held.push(attemptId), true) },
      downloader: { download: async () => { throw new Error('none'); } } as never,
    });
    expect(q(open, 'SELECT take_id, state FROM attempt ORDER BY created_at').map((r) => r.state)).toEqual(['generating', 'unknown', 'waiting']);
    expect(held).toHaveLength(1);
    expect(q(open, `SELECT status FROM take WHERE id = '${takes[1]}'`)).toEqual([{ status: 'unknown' }]);
    expect(hist(id).items.map((i) => i.takeId)).toEqual([takes[2], takes[1], takes[0]]);
  });
});
