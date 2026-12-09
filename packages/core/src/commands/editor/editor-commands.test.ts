// editor.save and editor.get (E0-T04).
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyEditorProject } from '@kine/schema';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { query as editorGet } from '../../queries/editor-get';
import { command as assemble, meta as assembleMeta } from './assemble';
import { command as save, meta } from './save';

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
