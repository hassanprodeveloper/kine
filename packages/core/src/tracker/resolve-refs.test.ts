import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { encodeRefs, planRefs, voiceRefsForShot } from './resolve-refs';

let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kine-refs-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('encodeRefs', () => {
  it('numbers tokens per kind and encodes files as data URIs', async () => {
    writeFileSync(join(root, 'a.png'), 'AA');
    const out = await encodeRefs(root, [{ kind: 'image', relPath: 'a.png', mime: 'image/png' }, { kind: 'image', relPath: 'a.png' }], {});
    expect(out.map((r) => r.token)).toEqual(['Image 1', 'Image 2']);
    expect(out[0]).toMatchObject({ url: `data:image/png;base64,${Buffer.from('AA').toString('base64')}`, bytes: 2 });
  });

  it('rejects a path outside the project and a missing file in plain words', async () => {
    await expect(encodeRefs(root, [{ kind: 'image', relPath: '../x.png' }], {})).rejects.toMatchObject({ kine: { message: 'Image 1 points outside the project' } });
    await expect(encodeRefs(root, [{ kind: 'image', relPath: 'nope.png' }], {})).rejects.toMatchObject({ kine: { message: 'Image 1 is missing on disk, so the request was not sent' } });
  });
});

describe('voiceRefsForShot (V14-T04, DL-33)', () => {
  const mk = () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE asset (id TEXT PRIMARY KEY, kind TEXT, rel_path TEXT, mime TEXT, width INT, height INT, duration_ms INT, size_bytes INT, state TEXT, created_at INT);
      CREATE TABLE look (id TEXT PRIMARY KEY, subject_id TEXT, voice_ref_asset_id TEXT, locked_sheet_asset_id TEXT);
      CREATE TABLE identity (look_id TEXT, provider TEXT, kind TEXT, status TEXT, external_id TEXT);
      CREATE TABLE shot_look (shot_id TEXT, subject_id TEXT, look_id TEXT);`);
    const asset = (id: string, at: number) => db.prepare("INSERT INTO asset VALUES (?, 'audio', ?, 'audio/wav', NULL, NULL, 5000, 100, 'ready', ?)").run(id, `${id}.wav`, at);
    return { db, asset };
  };
  it('two speakers give two audio refs in speaker order, tokens Audio 1 and Audio 2', async () => {
    const { db, asset } = mk();
    asset('va', 1); asset('vb', 2);
    db.exec("INSERT INTO look VALUES ('la','A','va',NULL),('lb','B','vb',NULL); INSERT INTO shot_look VALUES ('s','A','la'),('s','B','lb')");
    const v = voiceRefsForShot(db, 's', ['B', 'A', 'B']);
    expect(v.refs).toEqual([{ assetId: 'vb', role: 'voice' }, { assetId: 'va', role: 'voice' }]);
    expect(v.warnings).toEqual([]);
    writeFileSync(join(root, 'va.wav'), 'a'); writeFileSync(join(root, 'vb.wav'), 'b');
    const enc = await encodeRefs(root, planRefs(db, v.refs, { seedance: true }), {});
    expect(enc.map((r) => [r.token, r.assetId, r.kind])).toEqual([['Audio 1', 'vb', 'audio'], ['Audio 2', 'va', 'audio']]);
  });
  it('falls back to the newest voice ref of another look of the character with PF-VOICE; none -> skipped', () => {
    const { db, asset } = mk();
    asset('old', 1); asset('new', 9);
    db.exec("INSERT INTO look VALUES ('l1','A',NULL,NULL),('l2','A','old',NULL),('l3','A','new',NULL),('l9','C',NULL,NULL); INSERT INTO shot_look VALUES ('s','A','l1'),('s','C','l9')");
    const v = voiceRefsForShot(db, 's', ['A', 'C']);
    expect(v.refs).toEqual([{ assetId: 'new', role: 'voice' }]);
    expect(v.warnings.map((w) => [w.ruleId, w.subjectId])).toEqual([['PF-VOICE', 'A']]);
  });
});

describe('planRefs for a non-BytePlus video request (V18-T01)', () => {
  it('keeps a video ref and its role when the Seedance-only rules are off', async () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE asset (id TEXT PRIMARY KEY, kind TEXT, rel_path TEXT, mime TEXT, width INT, height INT, duration_ms INT, size_bytes INT, state TEXT, created_at INT);
      CREATE TABLE look (id TEXT PRIMARY KEY, locked_sheet_asset_id TEXT);
      CREATE TABLE identity (look_id TEXT, provider TEXT, kind TEXT, status TEXT, external_id TEXT);`);
    db.prepare("INSERT INTO asset VALUES ('v1','video','v1.mp4','video/mp4',NULL,NULL,4000,10,'ready',1)").run();
    const plan = planRefs(db, [{ assetId: 'v1', role: 'reference_video' }], { seedance: false });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ kind: 'video', assetId: 'v1', role: 'reference_video' });
    const root = mkdtempSync(join(tmpdir(), 'kine-refs-'));
    writeFileSync(join(root, 'v1.mp4'), 'x');
    const enc = await encodeRefs(root, plan, {});
    expect(enc[0]).toMatchObject({ kind: 'video', role: 'reference_video' });
    rmSync(root, { recursive: true, force: true });
    // BytePlus video: the video ref is dropped (05 §7 P-2).
    expect(planRefs(db, [{ assetId: 'v1' }], { seedance: true })).toEqual([]);
  });
});
