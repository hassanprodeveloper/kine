// scene.detail (03 §4, W17): the scene panel's one data source, from project.db only (S2-T08).
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SceneDetailResultSchema, querySchemas, type SceneDetailResult } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './scene-detail';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''))
  .join('\n');

let db: InstanceType<typeof Database>;

const run = (sceneId: string, projectId: string | null = 'p'): SceneDetailResult => {
  const open = { root: '/x', db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  const engine = { get: () => projects } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return query.handle(ctx, { sceneId }) as SceneDetailResult;
};

const ins = (table: string, row: Record<string, unknown>): void => {
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(row));
};
const subject = (id: string, kind: string, name: string): void => ins('subject', { id, kind, name, slug: id, node_id: `n-${id}` });
const asset = (id: string): void => ins('asset', { id, kind: 'image', role: 'take', rel_path: `a/${id}.png`, state: 'ready', origin: 'generated', mime: 'image/png', created_at: 1 });
const look = (id: string, subjectId: string, name: string, locked: string | null): void => {
  if (locked !== null) asset(locked);
  ins('look', { id, subject_id: subjectId, name, slug: id, locked_sheet_asset_id: locked, locked_at: locked === null ? null : 1 });
};
const scene = (over: Record<string, unknown> = {}): void =>
  ins('scene', { id: 's1', order_key: 'a0', folder_name: 'S005_night', slugline: 'EXT. ROAD - NIGHT', summary: 'She drives.', est_duration_sec: 40, text: 'EXT. ROAD - NIGHT\nShe drives.', script_version_id: 'sv1', ...over });

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,style_json,created_at,updated_at) VALUES ('p','Film','film',3,?,1,1)").run(JSON.stringify({ lens: '35mm', filmLook: 'Grain' }));
  ins('script_version', { id: 'sv1', version: 1, source: 'pasted', rel_path: 'script/v1.md', sha256: 'x', created_at: 1 });
});
afterEach(() => db.close());

describe('scene.detail', () => {
  it('is discovered by convention, on the project stream, with its contract registered', () => {
    expect(discoverQueries().get('scene.detail')?.stream).toBe('project');
    expect(querySchemas['scene.detail']).toBeDefined();
  });

  it('refuses when no project is open and for an unknown scene', () => {
    expect(() => run('s1', null)).toThrow(/No film is open/);
    expect(() => run('nope')).toThrow(/unknown scene/);
  });

  it('returns the scene fields, number from the folder, text, script version and shots node', () => {
    scene({ shots_node_id: 'sn1' });
    const r = run('s1');
    expect(SceneDetailResultSchema.parse(r)).toEqual(r);
    expect(r).toMatchObject({
      id: 's1',
      number: 5,
      name: 'EXT. ROAD - NIGHT',
      slugline: 'EXT. ROAD - NIGHT',
      summary: 'She drives.',
      estDurationSec: 40,
      text: 'EXT. ROAD - NIGHT\nShe drives.',
      scriptVersionId: 'sv1',
      shotsNodeId: 'sn1',
      approved: false,
      status: 'not_approved',
      characterCount: 0,
      characters: [],
      props: [],
      location: null,
    });
  });

  it('returns scriptVersionId null for a scene with none, and the 1-based position when the folder has no number', () => {
    scene({ id: 'a', order_key: 'a0', folder_name: 'intro', script_version_id: null });
    scene({ id: 'b', order_key: 'a1', folder_name: 'outro' });
    expect(run('a')).toMatchObject({ scriptVersionId: null, number: 1 });
    expect(run('b').number).toBe(2);
  });

  it('returns the bible, null when unset', () => {
    scene();
    expect(run('s1').bible).toBeNull();
    const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [], carriesOver: [] };
    db.prepare("UPDATE scene SET bible_json = ? WHERE id = 's1'").run(JSON.stringify(bible));
    expect(run('s1').bible).toEqual(bible);
  });

  it('returns the plan and its stage, null when unset', () => {
    scene();
    expect(run('s1')).toMatchObject({ plan: null, planStage: null });
    const plan = { intent: 'Ana waits.', coverage: [{ purpose: 'Establish', framing: 'wide', camera: { kind: 'static' }, reason: 'Where she is' }], signatureShot: null, moveVariety: '' };
    db.prepare("UPDATE scene SET plan_json = ? WHERE id = 's1'").run(JSON.stringify(plan));
    db.prepare("INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES ('st1', (SELECT id FROM project LIMIT 1), 'scene', 's1', 'plan', 'awaiting_confirmation', 1)").run();
    expect(run('s1')).toMatchObject({ plan, planStage: 'awaiting_confirmation' });
  });

  it('returns the sound plan, null when unset or stored invalid', () => {
    scene();
    expect(run('s1').soundPlan).toBeNull();
    const plan = { ambience: 'Rain', foley: [], music: { state: 'none', note: '' }, entries: [], silences: [], transitions: [], isTurn: false };
    db.prepare("UPDATE scene SET sound_json = ? WHERE id = 's1'").run(JSON.stringify(plan));
    expect(run('s1').soundPlan).toEqual(plan);
    db.prepare("UPDATE scene SET sound_json = '{\"bad\":1}' WHERE id = 's1'").run();
    expect(run('s1').soundPlan).toBeNull();
    expect(db.prepare("SELECT sound_json AS j FROM scene WHERE id = 's1'").get()).toEqual({ j: '{"bad":1}' });
  });

  describe('look used', () => {
    beforeEach(() => {
      scene();
      subject('c1', 'character', 'Mara');
      subject('c2', 'character', 'Ben');
    });

    it('is the frozen scene_subject.look_id when set (even if another look sorts first)', () => {
      look('l1', 'c1', 'Day', 'a1');
      look('l2', 'c1', 'Coat', 'a2');
      ins('scene_subject', { scene_id: 's1', subject_id: 'c1', look_id: 'l2' });
      expect(run('s1').characters[0]).toEqual({ subjectId: 'c1', name: 'Mara', lookUsed: { lookId: 'l2', name: 'Coat', lockedAssetId: 'a2', previewAssetId: 'a2' } });
    });

    it('is the first locked look in look order (ORDER BY look.id), skipping unlocked looks', () => {
      look('l1', 'c1', 'Unlocked', null);
      look('l3', 'c1', 'Third', 'a3');
      look('l2', 'c1', 'Second', 'a2');
      ins('scene_subject', { scene_id: 's1', subject_id: 'c1', look_id: null });
      expect(run('s1').characters[0]!.lookUsed).toEqual({ lookId: 'l2', name: 'Second', lockedAssetId: 'a2', previewAssetId: 'a2' });
    });

    describe('previewAssetId (DL-89)', () => {
      const sheet = (cardId: string, lookId: string, assetId: string, at: number, status = 'ready'): void => {
        if (db.prepare('SELECT 1 FROM card WHERE id = ?').get(cardId) === undefined) ins('card', { id: cardId, node_id: 'nd', kind: 'sheet', look_id: lookId });
        asset(assetId);
        ins('take', { id: `t-${assetId}`, card_id: cardId, number: at, kind: 'standard', request_json: '{}', status, output_asset_id: assetId, created_at: at });
      };
      beforeEach(() => {
        ins('node', { id: 'nd', type: 'elements', canvas: 'root', idem_key: 'k', state: 'ready', created_at: 1, updated_at: 1 });
        ins('scene_subject', { scene_id: 's1', subject_id: 'c1', look_id: null });
      });
      it('is the locked sheet when the look is locked', () => {
        look('l1', 'c1', 'Day', 'a1');
        sheet('k1', 'l1', 'x1', 5);
        expect(run('s1').characters[0]!.lookUsed).toMatchObject({ lockedAssetId: 'a1', previewAssetId: 'a1' });
      });
      it('is the newest ready sheet of the look used, skipping takes that are not ready', () => {
        look('l1', 'c1', 'Day', 'a1');
        ins('look', { id: 'l0', subject_id: 'c1', name: 'Plain', slug: 'l0', locked_sheet_asset_id: null });
        ins('scene_subject', { scene_id: 's1', subject_id: 'c2', look_id: 'l0' });
        subject('c3', 'character', 'Zed');
        ins('look', { id: 'z1', subject_id: 'c3', name: 'Z', slug: 'z1', locked_sheet_asset_id: null });
        ins('scene_subject', { scene_id: 's1', subject_id: 'c3', look_id: 'z1' });
        sheet('kz', 'z1', 'old', 1);
        sheet('kz', 'z1', 'new', 9);
        sheet('kz', 'z1', 'failed', 20, 'failed');
        const zed = run('s1').characters.find((c) => c.subjectId === 'c3')!;
        expect(zed.lookUsed).toMatchObject({ lockedAssetId: null, previewAssetId: 'new' });
      });
      it('falls back to the subject newest ready sheet of any look, and to null with none', () => {
        look('l1', 'c1', 'Day', 'a1');
        subject('c3', 'character', 'Zed');
        ins('look', { id: 'l9', subject_id: 'c3', name: 'Other', slug: 'l9', locked_sheet_asset_id: null });
        ins('look', { id: 'z1', subject_id: 'c3', name: 'Z', slug: 'z1', locked_sheet_asset_id: null });
        ins('scene_subject', { scene_id: 's1', subject_id: 'c3', look_id: 'z1' });
        sheet('kz', 'l9', 'other', 3);
        expect(run('s1').characters.find((c) => c.subjectId === 'c3')!.lookUsed).toMatchObject({ lookId: 'z1', previewAssetId: 'other' });
      });
      it('gives an unlocked subject with a ready sheet a look used (name of that look, not locked); without one stays null', () => {
        look('l1', 'c2', 'V2', null);
        sheet('k2', 'l1', 'x2', 4);
        ins('scene_subject', { scene_id: 's1', subject_id: 'c2', look_id: null });
        const ben = run('s1').characters.find((c) => c.subjectId === 'c2')!;
        expect(ben.lookUsed).toEqual({ lookId: 'l1', name: 'V2', lockedAssetId: null, previewAssetId: 'x2' });
      });
    });

    it('is null when the subject has no locked look', () => {
      look('l1', 'c2', 'Unlocked', null);
      ins('scene_subject', { scene_id: 's1', subject_id: 'c2', look_id: null });
      expect(run('s1').characters[0]).toEqual({ subjectId: 'c2', name: 'Ben', lookUsed: null });
    });

    it('applies to the location and to props, and character count counts only characters', () => {
      subject('loc', 'location', 'Road');
      subject('pr', 'prop', 'Lantern');
      look('lL', 'loc', 'Night', 'aL');
      look('lP', 'pr', 'Brass', 'aP');
      db.prepare("UPDATE scene SET location_subject_id = 'loc'").run();
      ins('scene_subject', { scene_id: 's1', subject_id: 'c1', look_id: null });
      ins('scene_subject', { scene_id: 's1', subject_id: 'c2', look_id: null });
      ins('scene_subject', { scene_id: 's1', subject_id: 'pr', look_id: null });
      ins('scene_subject', { scene_id: 's1', subject_id: 'loc', look_id: null });
      const r = run('s1');
      expect(r.location).toEqual({ subjectId: 'loc', name: 'Road', lookUsed: { lookId: 'lL', name: 'Night', lockedAssetId: 'aL', previewAssetId: 'aL' } });
      expect(r.props).toEqual([{ subjectId: 'pr', name: 'Lantern', lookUsed: { lookId: 'lP', name: 'Brass', lockedAssetId: 'aP', previewAssetId: 'aP' } }]);
      expect(r.characters.map((c) => c.subjectId)).toEqual(['c1', 'c2']);
      expect(r.characterCount).toBe(2);
    });

    it('leaves out deleted subjects', () => {
      ins('scene_subject', { scene_id: 's1', subject_id: 'c1', look_id: null });
      db.prepare('UPDATE subject SET deleted_at = 5 WHERE id = ?').run('c1');
      expect(run('s1').characters).toEqual([]);
    });
  });

  describe('film look', () => {
    it('is the project style when the scene has no override', () => {
      scene();
      expect(run('s1').filmLook).toEqual({ overridden: false, lens: '35mm', lighting: null, palette: null, filmLook: 'Grain', freeText: null });
    });
    it('is the scene override when it has at least one field (it replaces the project style)', () => {
      scene({ style_override_json: JSON.stringify({ lighting: 'Low key' }) });
      expect(run('s1').filmLook).toEqual({ overridden: true, lens: null, lighting: 'Low key', palette: null, filmLook: null, freeText: null });
    });
    it('treats an empty override as no override', () => {
      scene({ style_override_json: '{}' });
      expect(run('s1').filmLook.overridden).toBe(false);
    });
  });

  describe('status (04 §6)', () => {
    const shot = (id: string, status: string): void =>
      ins('shot', { id, scene_id: 's1', order_key: id, folder_name: id, duration_sec: 4, spec_json: '{}', status });
    beforeEach(() => scene());

    it('not_approved while approved_at is null', () => {
      expect(run('s1')).toMatchObject({ status: 'not_approved', approved: false });
    });
    it('approved with no shots node, or with no shot started', () => {
      db.prepare('UPDATE scene SET approved_at = 9').run();
      expect(run('s1')).toMatchObject({ status: 'approved', approved: true });
      shot('h1', 'draft_spec');
      expect(run('s1').status).toBe('approved');
    });
    it('in_progress when a shot is not approved and work has started (a take exists)', () => {
      db.prepare('UPDATE scene SET approved_at = 9').run();
      shot('h1', 'approved');
      shot('h2', 'generating');
      ins('node', { id: 'n1', type: 'shots', canvas: 'scene:s1', idem_key: 'k', state: 'ready', approval: 'none', created_at: 1, updated_at: 1 });
      ins('card', { id: 'c1', node_id: 'n1', kind: 'shot_video', shot_id: 'h2' });
      ins('take', { id: 't1', card_id: 'c1', number: 1, variant_index: 0, kind: 'draft', request_json: '{}', status: 'generating', created_at: 1 });
      expect(run('s1').status).toBe('in_progress');
    });
    it('reopened while approved_at is null and the scene stage record was reopened; approving again clears it (A-V17-7)', () => {
      const rec = (n: number): void => {
        db.prepare("DELETE FROM stage_record WHERE subject_id = 's1'").run();
        db.prepare("INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at, reopen_count) VALUES ('sr1', (SELECT id FROM project LIMIT 1), 'scene', 's1', 'scene', 'draft', 1, ?)").run(n);
      };
      db.prepare('UPDATE scene SET approved_at = 9').run();
      expect(run('s1').status).toBe('approved');
      db.prepare('UPDATE scene SET approved_at = NULL').run();
      rec(1);
      expect(run('s1').status).toBe('reopened');
      db.prepare('UPDATE scene SET approved_at = 12').run();
      expect(run('s1').status).toBe('approved');
      db.prepare('UPDATE scene SET approved_at = NULL').run();
      rec(0);
      expect(run('s1').status).toBe('not_approved');
    });
    it('all_shots_approved when every shot is approved', () => {
      db.prepare('UPDATE scene SET approved_at = 9').run();
      shot('h1', 'approved');
      shot('h2', 'approved');
      expect(run('s1').status).toBe('all_shots_approved');
    });
  });
});
