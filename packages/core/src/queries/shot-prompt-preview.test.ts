// shot.promptPreview (V7-T14, SG-07): override vs formatted, constants, camera lock, style, frame refs, lint, errors, and no writes.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ShotPromptPreviewResultSchema, querySchemas } from '@kine/schema';
import { createCatalog } from '../catalog';
import type { EngineContext } from '../modules';
import { manifest as seedance } from '../providers/byteplus/models/seedance-2-5';
import { discoverQueries } from './registry';
import { query } from './shot-prompt-preview';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SHOT = '01JABCDEFGHJKMNPQRSTVWXYZ0';
const SHOT2 = '01JABCDEFGHJKMNPQRSTVWXYZ1';
let db: InstanceType<typeof Database>;

const run = (shotId: string = SHOT) => {
  const catalog = createCatalog({ a: { manifest: seedance } });
  const engine = {
    has: (k: string) => k === 'credentials',
    get: (k: string) => {
      if (k === 'projects') return { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
      if (k === 'catalog') return catalog;
      if (k === 'credentials') return { list: () => [{ provider: 'byteplus', kind: 'api_key', status: 'valid' }] };
      return { get: (key: string) => (key === 'defaults' ? { videoModel: null } : []) };
    },
  } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine } as Parameters<typeof query.handle>[0];
  return ShotPromptPreviewResultSchema.parse(query.handle(ctx, { shotId }));
};
const ins = (table: string, row: Record<string, unknown>): void => {
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(row));
};
const spec = (over: Record<string, unknown> = {}): string => JSON.stringify({ subjectAction: 'Ana lights a lantern.', shotSize: 'MS', ...over });
const counts = (): number[] => ['llm_run', 'job'].map((t) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);

beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.pragma('foreign_keys = OFF');
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Film','film',3,1,1)").run();
  ins('scene', { id: 's', order_key: 'a', folder_name: 'S001_a' });
  ins('shot', { id: SHOT, scene_id: 's', order_key: 'a', folder_name: 'SH01', duration_sec: 5, spec_json: spec(), prompt_override: null });
});
afterEach(() => db.close());

const setBible = (): void => {
  db.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify({ place: 'Cellar', time: 'Night', weather: 'Dry', light: 'Lantern', present: [], carriesOver: [] }), 's');
};
const setPlan = (status: string, camera: unknown, second?: unknown): void => {
  const item = (c: unknown) => ({ purpose: 'Establish', framing: 'wide', camera: c, reason: 'Where she is' });
  db.prepare('UPDATE scene SET plan_json = ? WHERE id = ?').run(JSON.stringify({ intent: 'x', coverage: [item(camera), ...(second === undefined ? [] : [item(second)])], signatureShot: null, moveVariety: '' }), 's');
  ins('stage_record', { id: 'st', project_id: 'p', subject_type: 'scene', subject_id: 's', stage: 'plan', status, updated_at: 1 });
};

describe('shot.promptPreview', () => {
  it('is discovered on the project stream with schemas', () => {
    expect(discoverQueries().get('shot.promptPreview')?.stream).toBe('project');
    expect(querySchemas['shot.promptPreview']).toBeDefined();
  });
  it('returns the formatted text for a shot without an override', () => {
    const r = run();
    expect(r).toMatchObject({ source: 'formatted', modelId: 'seedance-2.5', maxChars: 6000 });
    expect(r.prompt).toBe(r.formatted);
    expect(r.prompt).toContain('Ana lights a lantern.');
  });
  it('an override is returned verbatim with the formatted text alongside; clearing it returns the formatted text', () => {
    db.prepare("UPDATE shot SET prompt_override = 'My own words.' WHERE id = ?").run(SHOT);
    const r = run();
    expect(r).toMatchObject({ source: 'override', prompt: 'My own words.' });
    expect(r.formatted).toContain('Ana lights a lantern.');
    db.prepare('UPDATE shot SET prompt_override = NULL WHERE id = ?').run(SHOT);
    const c = run();
    expect(c.source).toBe('formatted');
    expect(c.prompt).toBe(c.formatted);
  });
  it('puts the scene constants first', () => {
    setBible();
    expect(run().prompt.startsWith('Scene constants:\nPlace: Cellar')).toBe(true);
  });
  it('follows the stored prompt switch (V10-T06)', () => {
    setBible();
    expect(run().prompt).toContain('Scene constants:');
    db.prepare('UPDATE project SET settings_json = ?').run(JSON.stringify({ promptSwitches: { constantsBlock: false } }));
    expect(run().prompt).not.toContain('Scene constants:');
  });
  it('adds the camera lock sentence only for a confirmed plan, by position among the scene shots', () => {
    setPlan('confirmed', { kind: 'static' });
    expect(run().prompt).toContain('Camera: static, no movement.');
    db.prepare("UPDATE stage_record SET status = 'awaiting_confirmation'").run();
    expect(run().prompt).not.toContain('Camera:');
  });
  it('the second shot takes the second coverage item', () => {
    ins('shot', { id: SHOT2, scene_id: 's', order_key: 'b', folder_name: 'SH02', duration_sec: 5, spec_json: spec(), prompt_override: null });
    setPlan('confirmed', { kind: 'static' }, { kind: 'move', move: 'dolly_in' });
    expect(run(SHOT2).prompt).toContain('Camera: dolly in only, no other movement.');
  });
  it('style on shows project style and the lock axes; policy off drops them', () => {
    db.prepare('UPDATE project SET style_json = ?, style_lock_json = ?').run(
      JSON.stringify({ lens: '35mm' }),
      JSON.stringify({ version: 1, imageAssetId: 'a', axes: { lens: 'x', light: 'soft', palette: 'teal', filmLook: 'grain', texture: 'dust', pace: 'slow' }, lockedAt: 1 }),
    );
    const on = run().prompt;
    expect(on).toContain('Style: lens 35mm.');
    expect(on).toContain('Style lock: lens x; light soft;');
    db.prepare('UPDATE project SET style_policy_json = ?').run(JSON.stringify({ inAssetImages: true, inVideoPrompts: false }));
    const off = run();
    expect(off.prompt).not.toContain('Style');
    expect(off.truncatedFields).toContain('style');
  });
  it('flags a vague word in the action', () => {
    db.prepare('UPDATE shot SET spec_json = ? WHERE id = ?').run(spec({ subjectAction: 'Ana does something nice, very beautiful.' }), SHOT);
    expect(run().lint.map((i) => i.code)).toContain('vague_word');
  });
  it('returns too_long as an issue with the untrimmed text instead of throwing', () => {
    const cut = db.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,refs_json) VALUES (?,?,?,?,?,?,'[]')");
    for (let i = 0; i < 4; i += 1) cut.run(`c${i}`, SHOT, i + 1, i, i + 1, 'x'.repeat(1900));
    const r = run();
    expect(r.lint.some((i) => i.code === 'too_long' && i.severity === 'error')).toBe(true);
    expect(r.formatted.length).toBeGreaterThan(6000);
  });
  it('warns when the chained previous shot is approved but its last frame is missing (V8-T05)', () => {
    ins('shot', { id: SHOT2, scene_id: 's', order_key: 'b', folder_name: 'SH02', duration_sec: 5, spec_json: spec(), prompt_override: null, chain_prev: 1 });
    expect(run(SHOT2).lint.some((i) => i.severity === 'warn' && i.message.includes('last frame'))).toBe(false);
    db.prepare("UPDATE shot SET status = 'approved' WHERE id = ?").run(SHOT);
    const warn = run(SHOT2).lint.find((i) => i.message === 'The last frame of SH01 is not ready yet.');
    expect(warn?.severity).toBe('warn');
  });
  it('shows the continuity block when the previous shot has an approved take with an end state; the switch off hides it (V8-T04)', () => {
    ins('shot', { id: SHOT2, scene_id: 's', order_key: 'b', folder_name: 'SH02', duration_sec: 5, spec_json: spec(), prompt_override: null });
    ins('node', { id: 'n1', type: 'shots', canvas: 'c', idem_key: 'k', state: 'ready', created_at: 1, updated_at: 1 });
    ins('card', { id: 'cv', node_id: 'n1', kind: 'shot_video', shot_id: SHOT });
    ins('take', { id: 'tk', card_id: 'cv', number: 1, kind: 'standard', request_json: '{}', status: 'ready', created_at: 1, approved_at: 1, end_state_json: JSON.stringify({ pose: 'crouched', position: 'left third', light: 'cold rim', props: [], source: 'claude' }) });
    expect(run(SHOT2).prompt).toContain('Continuity from the previous shot:\nPose: crouched');
    db.prepare("UPDATE project SET settings_json = '{\"carryContinuity\":false}'").run();
    expect(run(SHOT2).prompt).not.toContain('Continuity from the previous shot:');
  });
  it('refuses an unknown shot', () => {
    expect(() => run('01JABCDEFGHJKMNPQRSTVWXYZ9')).toThrow(/unknown shot/);
  });
  it('writes nothing', () => {
    run();
    expect(counts()).toEqual([0, 0]);
  });
});
