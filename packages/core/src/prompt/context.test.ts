// Shot format context reader (V7-T14, SG-07): frame refs mirror card.generate; context fields come from the database.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { manifest as seedance } from '../providers/byteplus/models/seedance-2-5';
import { formatShotPrompt } from './format';
import { continuityBlock } from './continuity';
import { shotFormatContext, shotRequestRefs } from './context';

const DIR = resolve(__dirname, '../../../../migrations/project');
let db: InstanceType<typeof Database>;
const ins = (table: string, row: Record<string, unknown>): void => {
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(row));
};
const shot = (id: string, key: string, over: Record<string, unknown> = {}): void =>
  ins('shot', { id, scene_id: 's', order_key: key, folder_name: `SH${key}`, duration_sec: 5, spec_json: JSON.stringify({ subjectAction: 'Ana walks.' }), ...over });
const asset = (id: string, over: Record<string, unknown> = {}): void =>
  ins('asset', { id, kind: 'image', role: 'take', rel_path: `a/${id}.png`, state: 'ready', origin: 'generated', mime: 'image/png', created_at: 1, ...over });
const approved = (cardId: string, kind: string, shotId: string, assetId: string): void => {
  ins('card', { id: cardId, node_id: `n${cardId}`, kind, shot_id: shotId, selected_take_id: `t${cardId}` });
  ins('take', { id: `t${cardId}`, card_id: cardId, number: 1, kind: 'standard', request_json: '{}', status: 'ready', created_at: 1, approved_at: 1, output_asset_id: assetId });
};

beforeEach(() => {
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.pragma('foreign_keys = OFF');
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Film','film',3,1,1)").run();
  ins('scene', { id: 's', order_key: 'a', folder_name: 'S001_a' });
  shot('a', 'a');
});
afterEach(() => db.close());

describe('shotRequestRefs', () => {
  it('has no refs without approved frames', () => {
    expect(shotRequestRefs(db as never, 'a', seedance)).toEqual({ requests: [], refs: [], chainMissing: null });
  });
  it('an approved start keyframe is the first-frame request and an unnumbered keyframe_start ref', () => {
    asset('k1');
    approved('c1', 'keyframe_start', 'a', 'k1');
    const r = shotRequestRefs(db as never, 'a', seedance);
    expect(r.requests).toEqual([{ assetId: 'k1', role: 'first_frame' }]);
    expect(r.refs).toEqual([{ role: 'keyframe_start', subjectId: null, name: null, ref: { kind: 'first_frame', assetId: 'k1' } }]);
  });
  it('drops a frame the model does not take', () => {
    asset('k1');
    approved('c1', 'keyframe_start', 'a', 'k1');
    const noFirst = { capabilities: { ...seedance.capabilities, frames: { first: false, last: false, lastOnly: false } } };
    expect(shotRequestRefs(db as never, 'a', noFirst).refs).toEqual([]);
  });
  it('a chained shot starts from the previous shot video take frame; its own start keyframe wins', () => {
    shot('b', 'b', { chain_prev: 1 });
    asset('v1', { kind: 'video', role: 'take' });
    asset('f1', { role: 'keyframe', parent_asset_id: 'v1' });
    approved('cv', 'shot_video', 'a', 'v1');
    expect(shotRequestRefs(db as never, 'b', seedance).refs).toEqual([{ role: 'chain_frame', subjectId: null, name: null, ref: { kind: 'first_frame', assetId: 'f1' } }]);
    asset('k2');
    approved('c2', 'keyframe_start', 'b', 'k2');
    expect(shotRequestRefs(db as never, 'b', seedance).requests).toEqual([{ assetId: 'k2', role: 'first_frame' }]);
  });
});

describe('shotRequestRefs chainMissing (V8-T05)', () => {
  it('names the previous shot when it is approved but its last frame is not ready; keyframe wins; unapproved is not missing', () => {
    shot('b', 'b', { chain_prev: 1 });
    asset('v1', { kind: 'video', role: 'take' });
    approved('cv', 'shot_video', 'a', 'v1');
    expect(shotRequestRefs(db as never, 'b', seedance).chainMissing).toBeNull();
    db.prepare("UPDATE shot SET status = 'approved' WHERE id = 'a'").run();
    expect(shotRequestRefs(db as never, 'b', seedance).chainMissing).toEqual({ folderName: 'SHa' });
    asset('f1', { role: 'keyframe', parent_asset_id: 'v1', state: 'pending' });
    expect(shotRequestRefs(db as never, 'b', seedance).chainMissing).toEqual({ folderName: 'SHa' });
    const noFirst = { capabilities: { ...seedance.capabilities, frames: { first: false, last: false, lastOnly: false } } };
    expect(shotRequestRefs(db as never, 'b', noFirst).chainMissing).toBeNull();
    asset('k2');
    approved('c2', 'keyframe_start', 'b', 'k2');
    expect(shotRequestRefs(db as never, 'b', seedance).chainMissing).toBeNull();
  });
});

describe('shotFormatContext', () => {
  it('is null for an unknown shot', () => {
    expect(shotFormatContext(db as never, 'zz', seedance)).toBeNull();
  });
  it('fills spec gaps, defaults the language to English and reads the language preference', () => {
    const a = shotFormatContext(db as never, 'a', seedance);
    expect(a?.spec.subjectAction).toBe('Ana walks.');
    expect(a?.spec.durationSec).toBe(5);
    expect(a?.ctx).toMatchObject({ dialogueLanguage: 'English', constants: null, switches: { ownershipSentences: true, constantsBlock: true }, cameraLock: null, promptOverride: null, style: { inVideoPrompts: true, text: null, lockAxes: null } });
    db.prepare('UPDATE project SET preferences_json = ?').run(JSON.stringify({ fields: { language: { value: 'Spanish', source: 'user' } }, custom: [], profileOverrides: {} }));
    expect(shotFormatContext(db as never, 'a', seedance)?.ctx.dialogueLanguage).toBe('Spanish');
  });
  it('maps spec character/prop/location references that carry an asset into refs; others are skipped (V17-T09)', () => {
    const refs = [
      { role: 'character', subjectId: 'ana', lookId: null, assetId: 'x1', purpose: null },
      { role: 'location', subjectId: null, lookId: null, assetId: 'x2', purpose: null },
      { role: 'character', subjectId: 'ben', lookId: null, assetId: null, purpose: null },
      { role: 'style', subjectId: null, lookId: null, assetId: 'x3', purpose: null },
    ];
    db.prepare('UPDATE shot SET spec_json = ? WHERE id = ?').run(JSON.stringify({ subjectAction: 'Ana walks.', references: refs }), 'a');
    const built = shotFormatContext(db as never, 'a', seedance)!;
    expect(built.ctx.refs).toEqual([
      { role: 'character', subjectId: 'ana', name: null, ref: { kind: 'image', assetId: 'x1' } },
      { role: 'location', subjectId: null, name: null, ref: { kind: 'image', assetId: 'x2' } },
    ]);
  });
  it('a scene style override replaces the project style text', () => {
    db.prepare('UPDATE project SET style_json = ?').run(JSON.stringify({ lens: '35mm' }));
    db.prepare("UPDATE scene SET style_override_json = ? WHERE id = 's'").run(JSON.stringify({ lens: '85mm' }));
    expect(shotFormatContext(db as never, 'a', seedance)?.ctx.style.text).toBe('Style: lens 85mm.');
  });
  it('feeds the formatter with the same text the query shows', () => {
    const c = shotFormatContext(db as never, 'a', seedance);
    expect(formatShotPrompt(c!.spec, c!.cuts, c!.ctx).prompt).toContain('Ana walks.');
  });
});

describe('continuity (V8-T04, CT-07)', () => {
  const END = { pose: 'crouched', position: 'left third', light: 'cold rim', props: ['rope'], source: 'claude' };
  const setup = (endState: unknown = END, approvedAt: number | null = 1): void => {
    shot('b', 'b');
    asset('v1', { kind: 'video', role: 'take' });
    ins('card', { id: 'cv', node_id: 'ncv', kind: 'shot_video', shot_id: 'a', selected_take_id: 'tcv' });
    ins('take', { id: 'tcv', card_id: 'cv', number: 1, kind: 'standard', request_json: '{}', status: 'ready', created_at: 1, approved_at: approvedAt, output_asset_id: 'v1', end_state_json: endState === null ? null : JSON.stringify(endState) });
  };
  const text = (id: string): string | null => shotFormatContext(db as never, id, seedance)!.ctx.continuity;
  it('fills the block from the previous shot approved take end state; byte-same text twice', () => {
    setup();
    expect(text('b')).toBe(continuityBlock(END));
    expect(text('b')).toBe(text('b'));
    const { spec, cuts, ctx } = shotFormatContext(db as never, 'b', seedance)!;
    expect(formatShotPrompt(spec, cuts, ctx).prompt).toContain('Continuity from the previous shot:\nPose: crouched\nPosition: left third\nLight: cold rim\nProps: rope');
  });
  it('is null for the first shot, an unapproved take, a take without end state, or when the switch is off', () => {
    setup();
    expect(text('a')).toBeNull();
    db.prepare('UPDATE take SET approved_at = NULL').run();
    expect(text('b')).toBeNull();
    db.prepare('UPDATE take SET approved_at = 1, end_state_json = NULL').run();
    expect(text('b')).toBeNull();
    db.prepare('UPDATE take SET end_state_json = ?').run(JSON.stringify(END));
    expect(text('b')).not.toBeNull();
    db.prepare("UPDATE project SET settings_json = '{\"carryContinuity\":false}'").run();
    expect(text('b')).toBeNull();
  });
});
