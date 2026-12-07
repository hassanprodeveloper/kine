// Shot format context reader (V7-T14, spec 05 §6, Q-V7-2/3/9): builds the formatter's input from project.db, so the UI preview and Generate share one source.
import { parseStyleLockJson, ShotSpecSchema, type CameraLock, type ModelManifest, type ShotCut, type ShotSpec } from '@kine/schema';
import { parsePreferencesJson } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import { readCuts } from '../domain/shot-cuts';
import { parseStyleBlock, styleBlockText, styleLockText } from '../domain/style';
import { promptSwitchesOf } from '../domain/prompt-switches';
import { stylePolicyOf } from '../domain/style-policy';
import { readBible, sceneConstantsBlock } from '../scene/bible';
import { readPlan, readPlanStage } from '../scene/plan';
import { continuityBlock, previousEndState } from './continuity';
import type { FormatRef, ShotFormatContext } from './format';

/** A request reference as `card.generate` sends it. */
export interface RequestRef { assetId: string; role: 'first_frame' | 'last_frame' }

const json = (text: string | null | undefined): unknown => {
  if (text === null || text === undefined) return null;
  try { return JSON.parse(text) as unknown; } catch { return null; }
};

/**
 * The first/last-frame and chain-frame references `card.generate` builds (05 §7, DL-34, Q-V7-9): approved start/end keyframes where the model takes
 * them, else the chain frame of the previous shot's approved video take. `requests` is the Generate shape; `refs` is the formatter's.
 */
export function shotRequestRefs(sqlite: SqliteDb, shotId: string, manifest: Pick<ModelManifest, 'capabilities'>): { requests: RequestRef[]; refs: FormatRef[]; chainMissing: { folderName: string } | null } {
  const frames = sqlite
    .prepare(
      `SELECT c.kind, t.output_asset_id AS asset FROM card c JOIN take t ON t.id = c.selected_take_id
       WHERE c.shot_id = ? AND c.kind IN ('keyframe_start','keyframe_end') AND c.deleted_at IS NULL AND t.approved_at IS NOT NULL AND t.output_asset_id IS NOT NULL`,
    )
    .all(shotId) as { kind: 'keyframe_start' | 'keyframe_end'; asset: string }[];
  const requests: RequestRef[] = [];
  const refs: FormatRef[] = [];
  const push = (assetId: string, role: FormatRef['role'], kind: 'first_frame' | 'last_frame'): void => {
    requests.push({ assetId, role: kind });
    refs.push({ role, subjectId: null, name: null, ref: { kind, assetId } });
  };
  for (const f of frames) {
    if (f.kind === 'keyframe_start' ? manifest.capabilities.frames.first : manifest.capabilities.frames.last) {
      push(f.asset, f.kind, f.kind === 'keyframe_start' ? 'first_frame' : 'last_frame');
    }
  }
  let chainMissing: { folderName: string } | null = null;
  const self = sqlite.prepare('SELECT scene_id, order_key, chain_prev FROM shot WHERE id = ?').get(shotId) as { scene_id: string; order_key: string; chain_prev: number } | undefined;
  if (self !== undefined && self.chain_prev === 1 && manifest.capabilities.frames.first && !requests.some((r) => r.role === 'first_frame')) {
    const prev = sqlite.prepare('SELECT id, folder_name, status FROM shot WHERE scene_id = ? AND order_key < ? ORDER BY order_key DESC LIMIT 1').get(self.scene_id, self.order_key) as { id: string; folder_name: string; status: string } | undefined;
    const last = prev === undefined ? undefined : (sqlite
      .prepare(
        `SELECT k.id FROM card c JOIN take t ON t.card_id = c.id JOIN asset k ON k.parent_asset_id = t.output_asset_id AND k.role = 'keyframe' AND k.state = 'ready'
         WHERE c.shot_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL AND t.approved_at IS NOT NULL AND t.deleted_at IS NULL
         ORDER BY t.approved_at DESC, t.number DESC LIMIT 1`,
      )
      .get(prev.id) as { id: string } | undefined);
    if (last !== undefined) push(last.id, 'chain_frame', 'first_frame');
    // The previous shot is approved but its last frame is not ready: Generate refuses, the preview warns (V8-T05).
    else if (prev !== undefined && prev.status === 'approved') chainMissing = { folderName: prev.folder_name };
  }
  return { requests, refs, chainMissing };
}

/** The shot's spec (stored JSON, gaps filled), its cuts and the formatter context. Null for an unknown shot. */
export function shotFormatContext(sqlite: SqliteDb, shotId: string, manifest: Pick<ModelManifest, 'capabilities'>): { spec: ShotSpec; cuts: ShotCut[]; ctx: ShotFormatContext } | null {
  const shot = sqlite.prepare('SELECT scene_id, order_key, duration_sec, spec_json, prompt_override FROM shot WHERE id = ?').get(shotId) as
    { scene_id: string; order_key: string; duration_sec: number; spec_json: string; prompt_override: string | null } | undefined;
  const cuts = readCuts(sqlite, shotId);
  if (shot === undefined || cuts === null) return null;
  const stored = json(shot.spec_json);
  const raw = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const spec = ShotSpecSchema.parse({
    subjectAction: '', shotSize: null, cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null, environment: null,
    dialogue: [], sound: null, references: [], continuityNotes: null, negative: null, ...raw, durationSec: shot.duration_sec,
  });

  const bible = readBible(sqlite, shot.scene_id);
  let cameraLock: CameraLock | null = null;
  if (readPlanStage(sqlite, shot.scene_id) === 'confirmed') {
    const plan = readPlan(sqlite, shot.scene_id);
    const position = (sqlite.prepare('SELECT COUNT(*) AS n FROM shot WHERE scene_id = ? AND order_key < ?').get(shot.scene_id, shot.order_key) as { n: number }).n;
    cameraLock = plan?.coverage[position]?.camera ?? null;
  }

  const project = sqlite.prepare('SELECT style_json, style_lock_json, preferences_json, settings_json FROM project').get() as
    { style_json: string | null; style_lock_json: string | null; preferences_json: string; settings_json: string } | undefined;
  const sceneRow = sqlite.prepare('SELECT style_override_json AS o FROM scene WHERE id = ?').get(shot.scene_id) as { o: string | null } | undefined;
  const lock = parseStyleLockJson(project?.style_lock_json ?? null);

  const prefLanguage = parsePreferencesJson(project?.preferences_json ?? null).fields['language']?.value;
  const settings = json(project?.settings_json);
  const settingsLanguage = typeof settings === 'object' && settings !== null ? (settings as { dialogueLanguage?: unknown }).dialogueLanguage : undefined;
  const dialogueLanguage = [prefLanguage, settingsLanguage].find((v): v is string => typeof v === 'string' && v.trim() !== '') ?? 'English';

  const subjects = sqlite.prepare('SELECT id, name, kind FROM subject WHERE deleted_at IS NULL').all() as { id: string; name: string; kind: string }[];
  const { refs } = shotRequestRefs(sqlite, shotId, manifest);
  // V17-T09: the spec's character/prop/location references that carry an asset reach the formatter, so ownership sentences appear.
  for (const r of spec.references) {
    if ((r.role === 'character' || r.role === 'prop' || r.role === 'location') && r.assetId !== null) {
      refs.push({ role: r.role, subjectId: r.subjectId, name: null, ref: { kind: 'image', assetId: r.assetId } });
    }
  }

  const carry = (settings as { carryContinuity?: unknown } | null)?.carryContinuity !== false;
  const prevEnd = carry ? previousEndState(sqlite, shotId) : null;

  return {
    spec,
    cuts,
    ctx: {
      manifest,
      constants: bible === null ? null : sceneConstantsBlock(bible),
      continuity: prevEnd === null ? null : continuityBlock(prevEnd),
      refs,
      subjects,
      switches: promptSwitchesOf(sqlite),
      style: {
        inVideoPrompts: stylePolicyOf(sqlite).inVideoPrompts,
        text: styleBlockText(parseStyleBlock(json(project?.style_json)), parseStyleBlock(json(sceneRow?.o))),
        lockAxes: styleLockText(lock),
      },
      cameraLock,
      dialogueLanguage,
      promptOverride: shot.prompt_override,
    },
  };
}
