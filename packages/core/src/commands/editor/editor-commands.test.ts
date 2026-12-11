// editor.save and editor.get (E0-T04).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EditorProjectSchema, emptyEditorProject } from '@kine/schema';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { query as editorGet } from '../../queries/editor-get';
import { query as editorWaveform } from '../../queries/editor-waveform';
import { command as assemble, meta as assembleMeta } from './assemble';
import { command as save, meta } from './save';
import { command as sync, meta as syncMeta } from './sync';
import { command as saveWaveform, meta as waveformMeta } from './save-waveform';

const DIR = resolve(__dirname, '../../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
let emitted: unknown[][];
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  emitted = [];
});
afterEach(() => db.close());

const ctx = (): HandlerCtx => {
  const open = {
    root: '/x', readOnly: false, db: { sqlite: db },
    tx: <T>(fn: (t: { sqlite: unknown }) => T) => fn({ sqlite: db }),
    events: { emit: (e: unknown[]) => void emitted.push(e) },
  };
  const engine = { get: () => ({ current: () => open }) };
  return { client: { id: 'c', permissions: [] }, now: 10, projectId: 'p', engine } as unknown as HandlerCtx;
};

it('is discovered with metadata', () => {
  expect(discoverCommands().get('editor.save')).toBeDefined();
  expect(meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
});

it('editor.save emits one editor.updated {rev:1, origin:user}; editor.get returns it', async () => {
  const project = emptyEditorProject();
  project.markers.push({ id: 'm', time: 1, label: 'x', sceneId: null });
  expect(await save.handle(ctx(), { project, baseRev: 0, origin: 'user' })).toEqual({ rev: 1 });
  expect(emitted).toHaveLength(1);
  expect(emitted[0]).toEqual([{ type: 'editor.updated', entityId: 'p', data: { rev: 1, origin: 'user' } }]);
  expect(await editorGet.handle(ctx(), {})).toEqual({ project, rev: 1, fps: 24 });
});

describe('editor.assemble', () => {
  const addClip = (n: string, sceneKey: string, shotKey: string, state = 'ready') => {
    if (!db.prepare('SELECT 1 FROM scene WHERE id = ?').get(`sc-${sceneKey}`)) db.prepare('INSERT INTO scene (id,order_key,folder_name,slugline) VALUES (?,?,?,?)').run(`sc-${sceneKey}`, sceneKey, `S_${sceneKey}`, `Scene ${sceneKey}`);
    db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,'{}')").run(`sh${n}`, `sc-${sceneKey}`, shotKey, `SH${n}`);
    db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at,duration_ms) VALUES (?,'video','take',?,?,'generated',1,2000)").run(`a${n}`, `assets/${n}.mp4`, state);
    if (!db.prepare('SELECT 1 FROM node WHERE id = ?').get('n1')) db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n1','shots','main','k','ready',1,1)").run();
    db.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,?,'shot_video',?)").run(`c${n}`, 'n1', `sh${n}`);
    db.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES (?,?,1,'final','{}','ready',?,1)").run(`t${n}`, `c${n}`, `a${n}`);
    db.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(`t${n}`, `c${n}`);
  };

  it('is discovered with metadata', () => {
    expect(discoverCommands().get('editor.assemble')).toBeDefined();
    expect(assembleMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('assembles 2 ready clips once, then does nothing', async () => {
    addClip('1', 'a', 'a');
    addClip('2', 'a', 'b');
    expect(await assemble.handle(ctx(), {})).toEqual({ rev: 1, assembled: true });
    expect(emitted).toEqual([[{ type: 'editor.updated', entityId: 'p', data: { rev: 1, origin: 'auto' } }]]);
    const got = await editorGet.handle(ctx(), {});
    expect(got.project.tracks.main.elements).toHaveLength(2);
    expect(got.project.markers).toHaveLength(1);
    emitted.length = 0;
    expect(await assemble.handle(ctx(), {})).toEqual({ rev: 1, assembled: false });
    expect(emitted).toHaveLength(0);
  });

  it('a film with no ready clip writes nothing', async () => {
    addClip('1', 'a', 'a', 'pending');
    expect(await assemble.handle(ctx(), {})).toEqual({ rev: 0, assembled: false });
    expect(emitted).toHaveLength(0);
    expect(db.prepare('SELECT COUNT(*) AS n FROM editor_project').get()).toEqual({ n: 0 });
  });

  it('leaves a user-saved document unchanged', async () => {
    addClip('1', 'a', 'a');
    const project = emptyEditorProject();
    await save.handle(ctx(), { project, baseRev: 0, origin: 'user' });
    emitted.length = 0;
    expect(await assemble.handle(ctx(), {})).toEqual({ rev: 1, assembled: false });
    expect((await editorGet.handle(ctx(), {})).project).toEqual(project);
    expect(emitted).toHaveLength(0);
  });
});

describe('editor.sync', () => {
  const addShot = (n: string, state = 'ready', sceneKey = 'a') => {
    if (!db.prepare('SELECT 1 FROM scene WHERE id = ?').get(`sc-${sceneKey}`)) db.prepare('INSERT INTO scene (id,order_key,folder_name,slugline) VALUES (?,?,?,?)').run(`sc-${sceneKey}`, sceneKey, `S_${sceneKey}`, `Scene ${sceneKey}`);
    db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,'{}')").run(`sh${n}`, `sc-${sceneKey}`, n, `SH${n}`);
    db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at,duration_ms) VALUES (?,'video','take',?,?,'generated',1,2000)").run(`a${n}`, `assets/${n}.mp4`, state);
    if (!db.prepare('SELECT 1 FROM node WHERE id = ?').get('n1')) db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n1','shots','main','k','ready',1,1)").run();
    db.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,?,'shot_video',?)").run(`c${n}`, 'n1', `sh${n}`);
    db.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES (?,?,1,'final','{}',?,?,1)").run(`t${n}`, `c${n}`, state === 'ready' ? 'ready' : 'generating', `a${n}`, );
    if (state === 'ready') db.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(`t${n}`, `c${n}`);
  };
  const clips = async () => (await editorGet.handle(ctx(), {})).project.tracks.main.elements;

  it('is discovered with metadata', () => {
    expect(discoverCommands().get('editor.sync')).toBeDefined();
    expect(syncMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('rev 0 writes nothing', async () => {
    addShot('1');
    expect(await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false })).toEqual({ rev: 0, changed: false, changes: [], offers: [] });
    expect(db.prepare('SELECT COUNT(*) AS n FROM editor_project').get()).toEqual({ n: 0 });
    expect(emitted).toHaveLength(0);
  });

  it('inserts a new ready shot once (origin auto), then is idempotent', async () => {
    addShot('1');
    await assemble.handle(ctx(), {});
    addShot('2');
    emitted.length = 0;
    const res = await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false });
    expect(res).toMatchObject({ rev: 2, changed: true, offers: [] });
    expect(res.changes.map((c) => c.kind)).toEqual(['insert']);
    expect(emitted).toEqual([[{ type: 'editor.updated', entityId: 'p', data: { rev: 2, origin: 'auto' } }]]);
    const els = await clips();
    expect(els.map((e) => e.id)).toEqual(['clip-sh1', 'clip-sh2']);
    expect(els[1]!.startTime).toBe(els[0]!.startTime + els[0]!.duration);
    emitted.length = 0;
    expect(await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false })).toMatchObject({ rev: 2, changed: false, changes: [] });
    expect(emitted).toHaveLength(0);
  });

  it('a generating take is a placeholder; ready + selected becomes a replace', async () => {
    addShot('1');
    await assemble.handle(ctx(), {});
    addShot('2', 'pending');
    await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false });
    expect((await clips())[1]!.type).toBe('placeholder');
    db.prepare("UPDATE asset SET state = 'ready' WHERE id = 'a2'").run();
    db.prepare("UPDATE take SET status = 'ready' WHERE id = 't2'").run();
    db.prepare("UPDATE card SET selected_take_id = 't2' WHERE id = 'c2'").run();
    const res = await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false });
    expect(res.changes.map((c) => c.kind)).toEqual(['replace']);
    expect((await clips())[1]!.type).toBe('video');
  });

  it('a user clip is never changed: a swap is an offer, accepting it replaces with origin user', async () => {
    addShot('1');
    await assemble.handle(ctx(), {});
    const got = await editorGet.handle(ctx(), {});
    got.project.tracks.main.elements[0]!.origin = 'user';
    await save.handle(ctx(), { project: EditorProjectSchema.parse(got.project), baseRev: got.rev, origin: 'user' });
    db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at,duration_ms) VALUES ('a1b','video','take','assets/1b.mp4','ready','generated',1,2000)").run();
    db.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES ('t1b','c1',2,'final','{}','ready','a1b',1)").run();
    db.prepare("UPDATE card SET selected_take_id = 't1b' WHERE id = 'c1'").run();
    emitted.length = 0;
    const before = await editorGet.handle(ctx(), {});
    const res = await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false });
    expect(res).toMatchObject({ rev: before.rev, changed: false, changes: [] });
    expect(res.offers).toHaveLength(1);
    expect(res.offers[0]!.kind).toBe('swap');
    expect(emitted).toHaveLength(0);
    expect(await editorGet.handle(ctx(), {})).toEqual(before);
    const acc = await sync.handle(ctx(), { accept: [res.offers[0]!.id], rebuild: false, dryRun: false });
    expect(acc.changed).toBe(true);
    expect(acc.changes.map((c) => c.kind)).toEqual(['replace']);
    expect(emitted).toEqual([[{ type: 'editor.updated', entityId: 'p', data: { rev: before.rev + 1, origin: 'user' } }]]);
  });

  it('rebuild dry-run lists and writes nothing; rebuild writes the assembled project', async () => {
    addShot('1');
    await assemble.handle(ctx(), {});
    addShot('2');
    emitted.length = 0;
    const dry = await sync.handle(ctx(), { accept: [], rebuild: true, dryRun: true });
    expect(dry).toMatchObject({ rev: 1, changed: false, offers: [] });
    expect(dry.changes.map((c) => c.kind)).toEqual(['insert']);
    expect(emitted).toHaveLength(0);
    expect(await clips()).toHaveLength(1);
    const res = await sync.handle(ctx(), { accept: [], rebuild: true, dryRun: false });
    expect(res).toMatchObject({ rev: 2, changed: true });
    expect(await clips()).toHaveLength(2);
    expect(emitted).toEqual([[{ type: 'editor.updated', entityId: 'p', data: { rev: 2, origin: 'user' } }]]);
  });

  it('a deleted shot removes its auto clip', async () => {
    addShot('1');
    addShot('2');
    await assemble.handle(ctx(), {});
    db.prepare('DELETE FROM take WHERE card_id = ?').run('c2');
    db.prepare('DELETE FROM card WHERE id = ?').run('c2');
    db.prepare('DELETE FROM shot WHERE id = ?').run('sh2');
    const res = await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false });
    expect(res.changes.map((c) => c.kind)).toEqual(['remove']);
    expect((await clips()).map((e) => e.id)).toEqual(['clip-sh1']);
  });

  it('a user-deleted auto clip with its pair excluded stays deleted through sync', async () => {
    addShot('1');
    addShot('2');
    await assemble.handle(ctx(), {});
    const cur = await editorGet.handle(ctx(), {});
    const project = {
      ...cur.project,
      tracks: { ...cur.project.tracks, main: { ...cur.project.tracks.main, elements: cur.project.tracks.main.elements.filter((e) => e.id !== 'clip-sh2') } },
      excluded: [{ shotId: 'sh2', cardId: 'c2' }],
    };
    await save.handle(ctx(), { project, baseRev: cur.rev, origin: 'user' });
    const res = await sync.handle(ctx(), { accept: [], rebuild: false, dryRun: false });
    expect(res.changed).toBe(false);
    expect((await clips()).map((e) => e.id)).toEqual(['clip-sh1']);
  });
});


describe('editor.saveWaveform and editor.waveform (E5-T03a)', () => {
  const summary = { version: 1 as const, bucketsPerSecond: 100 as const, durationMs: 2000, peaks: [0, 10, 255, 7] };
  let root: string;
  beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kine-wf-'))));
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const wctx = (): HandlerCtx => {
    const open = { root, readOnly: false, db: { sqlite: db }, tx: <T>(fn: (t: { sqlite: unknown }) => T) => fn({ sqlite: db }), events: { emit: () => undefined } };
    return { client: { id: 'c', permissions: [] }, now: 10, projectId: 'p', engine: { get: () => ({ current: () => open }) } } as unknown as HandlerCtx;
  };
  const addAsset = (id: string, kind: string, state = 'ready') =>
    db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES (?,?,'import',?,?,'imported',1)").run(id, kind, `assets/${id}`, state);
  const rows = () => db.prepare("SELECT * FROM asset WHERE role = 'waveform'").all() as Record<string, unknown>[];

  it('is discovered with metadata', () => {
    expect(discoverCommands().get('editor.saveWaveform')).toBeDefined();
    expect(waveformMeta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('save then query returns the same peaks; the row is a ready derived child', async () => {
    addAsset('a1', 'audio');
    expect(await saveWaveform.handle(wctx(), { assetId: 'a1', summary })).toEqual({ saved: true });
    expect(await editorWaveform.handle(wctx(), { assetId: 'a1' })).toEqual({ summary });
    const [row] = rows();
    expect(row).toMatchObject({ kind: 'text', role: 'waveform', origin: 'derived', parent_asset_id: 'a1', rel_path: 'proxies/waveforms/a1.json', state: 'ready', mime: 'application/json' });
    expect(row?.size_bytes).toBeGreaterThan(0);
    expect(String(row?.sha256)).toMatch(/^[0-9a-f]{64}$/);
    expect(existsSync(join(root, 'proxies/waveforms/a1.json'))).toBe(true);
  });

  it('accepts a video source; a second save answers saved:false and keeps one row', async () => {
    addAsset('v1', 'video');
    expect(await saveWaveform.handle(wctx(), { assetId: 'v1', summary })).toEqual({ saved: true });
    expect(await saveWaveform.handle(wctx(), { assetId: 'v1', summary: { ...summary, peaks: [1] } })).toEqual({ saved: false });
    expect(rows()).toHaveLength(1);
    expect((await editorWaveform.handle(wctx(), { assetId: 'v1' })).summary?.peaks).toEqual(summary.peaks);
  });

  it.each([['image', 'ready'], ['audio', 'pending'], ['video', 'lost']])('refuses a %s source in state %s', async (kind, state) => {
    addAsset('x1', kind, state);
    expect(() => saveWaveform.handle(wctx(), { assetId: 'x1', summary })).toThrow(/^asset_not_ready:/);
    expect(rows()).toHaveLength(0);
  });

  it('refuses an unknown source', async () => {
    expect(() => saveWaveform.handle(wctx(), { assetId: 'nope', summary })).toThrow(/^asset_not_ready:/);
  });

  it('reads null when nothing is stored, or the file is deleted or invalid', async () => {
    addAsset('a2', 'audio');
    expect(await editorWaveform.handle(wctx(), { assetId: 'a2' })).toEqual({ summary: null });
    await saveWaveform.handle(wctx(), { assetId: 'a2', summary });
    rmSync(join(root, 'proxies/waveforms/a2.json'));
    expect(await editorWaveform.handle(wctx(), { assetId: 'a2' })).toEqual({ summary: null });
    mkdirSync(join(root, 'proxies/waveforms'), { recursive: true });
    writeFileSync(join(root, 'proxies/waveforms/a2.json'), '{"version":2}');
    expect(await editorWaveform.handle(wctx(), { assetId: 'a2' })).toEqual({ summary: null });
  });
});
