// Saved request references -> ResolvedRef[] for the adapter (05 §7; PL-68, PL-31).
// Two steps: `planRefs` (sync, reads the DB inside the submit transaction) and `encodeRefs` (async, reads files and
// base64-encodes them in a worker thread so the engine loop does not stall).
import { statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { Worker } from 'node:worker_threads';
import type Database from 'better-sqlite3';
import { kineError } from '../errors';
import type { ResolvedRef } from '../providers/types';

/** An image/audio/video file or an `asset://` id the request points at; `url` is set when no file is read. */
export interface RefPlan {
  kind: ResolvedRef['kind'];
  relPath?: string;
  url?: string;
  mime?: string;
  assetId?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  bytes?: number;
  role?: string;
}
export type EncodedRef = ResolvedRef & { width?: number; height?: number };

interface AssetRow { kind: 'image' | 'video' | 'audio'; rel_path: string; mime: string | null; width: number | null; height: number | null; duration_ms: number | null; size_bytes: number | null; state: string }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);

/** `seedance` (BytePlus video only, V18-T01): video refs have no base64 route (05 §7 P-2) and a character sheet is sent only as its `asset://` identity (DL-05). */
export function planRefs(sqlite: Database.Database, references: readonly unknown[], opts: { seedance: boolean }): RefPlan[] {
  const asset = sqlite.prepare('SELECT kind, rel_path, mime, width, height, duration_ms, size_bytes, state FROM asset WHERE id = ?');
  const identity = sqlite.prepare(
    "SELECT i.external_id AS ext FROM look l JOIN identity i ON i.look_id = l.id AND i.provider = 'byteplus' AND i.kind = 'byteplus_asset' AND i.status = 'active' WHERE l.locked_sheet_asset_id = ?",
  );
  const isCharacterSheet = sqlite.prepare('SELECT 1 FROM look WHERE locked_sheet_asset_id = ?');
  const out: RefPlan[] = [];
  for (const r of references) {
    if (!isObj(r)) continue;
    const assetId = s(r['assetId']);
    const role = s(r['role']);
    if (assetId === undefined) {
      // sheet request: `{ relPath, mime }`, always an image
      const relPath = s(r['relPath']);
      if (relPath !== undefined) out.push({ kind: 'image', relPath, ...(s(r['mime']) ? { mime: s(r['mime'])! } : {}) });
      continue;
    }
    const a = asset.get(assetId) as AssetRow | undefined;
    if (a === undefined || a.state !== 'ready') throw kineError('invalid_request', 'A reference file is missing or not ready');
    if (opts.seedance && isCharacterSheet.get(assetId) !== undefined) {
      const ext = (identity.get(assetId) as { ext: string | null } | undefined)?.ext;
      if (ext) out.push({ kind: 'image', url: `asset://${ext}`, assetId, ...(a.size_bytes ? { bytes: a.size_bytes } : {}), ...(a.width ? { width: a.width } : {}), ...(a.height ? { height: a.height } : {}) });
      continue; // no active identity: omitted
    }
    if (opts.seedance && a.kind === 'video') continue;
    const kind: ResolvedRef['kind'] = role === 'first_frame' || role === 'last_frame' ? role : a.kind;
    out.push({
      kind,
      relPath: a.rel_path,
      assetId,
      ...(role !== undefined ? { role } : {}),
      ...(a.mime ? { mime: a.mime } : {}),
      ...(a.width ? { width: a.width } : {}),
      ...(a.height ? { height: a.height } : {}),
      ...(a.duration_ms ? { durationSec: a.duration_ms / 1000 } : {}),
    });
  }
  return out;
}

export interface VoiceRefs {
  /** One `voice` reference per speaker with a voice ref, in order of first appearance (05 §7 token order). */
  refs: { assetId: string; role: 'voice' }[];
  /** `PF-VOICE` (DL-33): the speaker's look in this shot had no voice ref, another look's was used. */
  warnings: { ruleId: 'PF-VOICE'; subjectId: string; message: string }[];
}

/**
 * Voice refs of the characters who speak in a shot (05 §7, DL-33). `speakers` are the `ShotSpec.dialogue` speaker ids.
 * A speaker whose shot look has no voice ref gets the most recently added one of another look of the same subject; none -> skipped.
 * The caller adds the result to the request references only for a native-audio model with `refs.audios > 0`; count and seconds
 * are then checked by the manifest rules and `validateRefFiles` before any HTTP call.
 */
export function voiceRefsForShot(sqlite: Database.Database, shotId: string, speakers: readonly string[]): VoiceRefs {
  const own = sqlite.prepare('SELECT l.voice_ref_asset_id AS id FROM shot_look sl JOIN look l ON l.id = sl.look_id WHERE sl.shot_id = ? AND sl.subject_id = ?');
  const other = sqlite.prepare(
    "SELECT l.voice_ref_asset_id AS id FROM look l JOIN asset a ON a.id = l.voice_ref_asset_id WHERE l.subject_id = ? AND a.state = 'ready' ORDER BY a.created_at DESC, a.id DESC LIMIT 1",
  );
  const out: VoiceRefs = { refs: [], warnings: [] };
  for (const subjectId of new Set(speakers)) {
    let id = (own.get(shotId, subjectId) as { id: string | null } | undefined)?.id ?? null;
    if (id === null) {
      id = (other.get(subjectId) as { id: string | null } | undefined)?.id ?? null;
      if (id !== null) out.warnings.push({ ruleId: 'PF-VOICE', subjectId, message: 'This look has no voice reference, so another look of the same character is used' });
    }
    if (id !== null && !out.refs.some((r) => r.assetId === id)) out.refs.push({ assetId: id, role: 'voice' });
  }
  return out;
}

// Inline worker: reads one file and posts its base64.
const WORKER = "const{parentPort,workerData}=require('node:worker_threads');parentPort.postMessage(require('node:fs').readFileSync(workerData).toString('base64'));";
const encodeInWorker = (abs: string): Promise<string> =>
  new Promise((ok, fail) => {
    const w = new Worker(WORKER, { eval: true, workerData: abs });
    w.once('message', (m: string) => ok(m));
    w.once('error', fail);
  });

/** Tokens count per kind ("Image 1", "Image 2"); `maxBytes` is the per-file limit for images (05 §4.2). */
export async function encodeRefs(root: string, plan: readonly RefPlan[], limits: { imageMaxBytes?: number | undefined }): Promise<EncodedRef[]> {
  const count: Record<string, number> = {};
  const out: EncodedRef[] = [];
  for (const p of plan) {
    const n = (count[p.kind] = (count[p.kind] ?? 0) + 1);
    const label = p.kind === 'audio' ? 'Audio' : p.kind === 'video' ? 'Video' : 'Image';
    const base: EncodedRef = {
      kind: p.kind,
      token: `${label} ${n}`,
      ...(p.assetId ? { assetId: p.assetId } : {}),
      ...(p.mime ? { mime: p.mime } : {}),
      ...(p.width ? { width: p.width } : {}),
      ...(p.height ? { height: p.height } : {}),
      ...(p.durationSec ? { durationSec: p.durationSec } : {}),
      ...(p.bytes ? { bytes: p.bytes } : {}),
      ...(p.role !== undefined ? { role: p.role } : {}),
    };
    if (p.url !== undefined) {
      out.push({ ...base, url: p.url });
      continue;
    }
    const abs = resolve(join(root, p.relPath ?? ''));
    if (!abs.startsWith(resolve(root) + sep)) throw kineError('invalid_request', `${base.token} points outside the project`);
    let bytes: number;
    try {
      bytes = statSync(abs).size;
    } catch {
      throw kineError('invalid_request', `${base.token} is missing on disk, so the request was not sent`);
    }
    if (p.kind === 'image' && limits.imageMaxBytes !== undefined && bytes > limits.imageMaxBytes)
      throw kineError('invalid_request', `${base.token} is over ${Math.floor(limits.imageMaxBytes / 1_000_000)} MB`);
    const mime = p.mime ?? (p.kind === 'audio' ? 'audio/wav' : 'image/png');
    out.push({ ...base, mime, bytes, url: `data:${mime};base64,${await encodeInWorker(abs)}` });
  }
  return out;
}
