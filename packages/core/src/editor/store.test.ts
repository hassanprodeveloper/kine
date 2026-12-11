// E0-T04: editor project store over a project database.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { checkEditorAssets, migrateEditorDoc, projectFps, readEditorProject, writeEditorProject } from './store';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','video','take','a.mp4','ready','generated',1), ('a2','video','take','b.mp4','pending','generated',1)");
});
afterEach(() => db.close());

const withVideo = (assetId: string): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.main.elements.push({
    id: 'e1', type: 'video', name: 'Shot', startTime: 0, duration: 120000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', assetId, muted: false,
    source: { shotId: 's', cardId: 'c', takeId: 't', assetId },
  } as never);
  p.markers.push({ id: 'm1', time: 5, label: 'Mark', sceneId: null });
  return p;
};

describe('editor store', () => {
  it('empty database reads rev 0 and the empty project', () => {
    expect(readEditorProject(db)).toEqual({ project: emptyEditorProject(), rev: 0 });
  });
  it('save then read round-trips a project with a video element and a marker', () => {
    const p = withVideo('a1');
    expect(writeEditorProject(db, p, 0, 10)).toBe(1);
    expect(readEditorProject(db)).toEqual({ project: p, rev: 1 });
    expect(writeEditorProject(db, p, 1, 11)).toBe(2);
  });
  it('a save with an old baseRev throws stale_rev:', () => {
    writeEditorProject(db, emptyEditorProject(), 0, 10);
    expect(() => writeEditorProject(db, emptyEditorProject(), 0, 11)).toThrow(/stale_rev:/);
  });
  it('a non-ready or unknown asset throws asset_not_ready:', () => {
    expect(() => checkEditorAssets(db, withVideo('a2'))).toThrow(/asset_not_ready: a2/);
    expect(() => checkEditorAssets(db, withVideo('nope'))).toThrow(/asset_not_ready: nope/);
    expect(() => checkEditorAssets(db, withVideo('a1'))).not.toThrow();
  });
  it('a stored v1 row reads as v6 with identical tracks and excluded []', () => {
    const p = withVideo('a1');
    db.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES ('editor',1,?,1,1)").run(JSON.stringify({ ...p, version: 1 }));
    expect(readEditorProject(db)).toEqual({ project: { ...p, version: 6, excluded: [] }, rev: 1 });
  });
  it('a stored v2 row reads as v6 with excluded []', () => {
    const p = withVideo('a1');
    const v2: Record<string, unknown> = { ...p, version: 2 };
    delete v2.excluded;
    db.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES ('editor',2,?,1,1)").run(JSON.stringify(v2));
    expect(readEditorProject(db)).toEqual({ project: { ...p, version: 6, excluded: [] }, rev: 1 });
  });
  it('checkEditorAssets skips placeholders', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements.push({ id: 'ph', type: 'placeholder', name: 'S001_SH01', startTime: 0, duration: 120000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: 's', sceneId: 'sc' });
    expect(() => checkEditorAssets(db, p)).not.toThrow();
  });
  it('a stored v3 row reads as v6', () => {
    const p = withVideo('a1');
    db.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES ('editor',3,?,1,1)").run(JSON.stringify({ ...p, version: 3 }));
    expect(readEditorProject(db)).toEqual({ project: p, rev: 1 });
  });
  it('a stored v4 row reads as v6', () => {
    const p = withVideo('a1');
    db.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES ('editor',4,?,1,1)").run(JSON.stringify({ ...p, version: 4 }));
    expect(readEditorProject(db)).toEqual({ project: p, rev: 1 });
  });
  it('a stored v5 row reads as v6 unchanged', () => {
    const p = withVideo('a1');
    db.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES ('editor',5,?,1,1)").run(JSON.stringify({ ...p, version: 5 }));
    expect(readEditorProject(db)).toEqual({ project: p, rev: 1 });
  });
  it('a stored version 7 row throws editor_version:', () => {
    db.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES ('editor',7,'{}',1,1)").run();
    expect(() => readEditorProject(db)).toThrow(/editor_version:/);
    expect(() => migrateEditorDoc({}, 0)).toThrow(/editor_version:/);
  });
  it('projectFps reads timelineFps and defaults to 24', () => {
    db.exec("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','n','n',1,1,1)");
    expect(projectFps(db)).toBe(24);
    db.exec("UPDATE project SET settings_json = '{\"timelineFps\":25}'");
    expect(projectFps(db)).toBe(25);
  });
});
