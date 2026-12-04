// Finalize (W25, A-8): the final take of an approved shot. `finalizeTake` creates it inside the caller's transaction;
// `selectFinalOnReady` runs when any take becomes ready and makes a ready final take the selected, approved take.
import type { ModelManifest } from '@kine/schema';
import { kineError } from '../errors';
import type { EmitContext } from '../events/log';
import type { ProjectTx } from '../project/hooks';
import type { OpenProject } from '../project/service';
import { createSheetTake } from '../commands/sheet/generate';
import { sourceTakeImage } from '../commands/sheet/write-prompt';
import type { HandlerCtx } from '../commands/define';
import { createTakes } from './generate-takes';
import { takeRelPath } from './take';

interface DraftRow {
  id: string;
  card_id: string;
  kind: string;
  status: string;
  model_id: string | null;
  request_json: string;
  shot_id: string | null;
  shot_status: string | null;
  selected: string | null;
  take_count: number;
  shot_folder: string | null;
  scene_folder: string | null;
  duration_sec: number | null;
}

/** Creates the final take of `draftTakeId` (node-first: take + waiting attempt now, the tracker submits). */
export function finalizeTake(
  tx: ProjectTx,
  project: Pick<OpenProject, 'events' | 'id'>,
  emitCtx: EmitContext,
  now: number,
  catalog: { get(id: string): ModelManifest | undefined },
  input: { takeId: string; resolution?: string },
  sheetCtx?: Pick<HandlerCtx, 'engine' | 'now' | 'commandId' | 'client'>,
): { takeId: string; draftTakeId: string; cardId: string; outcome: 'submitted' | 'already_finalizing' } {
  const bad = (m: string) => kineError('invalid_request', m, { at: now });
  const d = tx.sqlite
    .prepare(
      `SELECT t.id, t.card_id, t.kind, t.status, t.model_id, t.request_json, c.shot_id, s.status AS shot_status, c.selected_take_id AS selected,
              c.take_count, s.folder_name AS shot_folder, sc.folder_name AS scene_folder, s.duration_sec
       FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN shot s ON s.id = c.shot_id LEFT JOIN scene sc ON sc.id = s.scene_id
       WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
    )
    .get(input.takeId) as DraftRow | undefined;
  if (d === undefined) throw bad(`unknown take ${input.takeId}`);
  if (d.kind !== 'draft') throw bad(`take ${d.id} is not a draft`);
  const existing = tx.sqlite
    .prepare("SELECT id FROM take WHERE parent_take_id = ? AND kind = 'final' AND deleted_at IS NULL AND status NOT IN ('failed','cancelled','expired') ORDER BY number DESC")
    .get(d.id) as { id: string } | undefined;
  if (existing !== undefined) return { takeId: existing.id, draftTakeId: d.id, cardId: d.card_id, outcome: 'already_finalizing' };
  if (d.status !== 'ready') throw bad(`take ${d.id} is ${d.status}; only a ready draft can be finalized`);
  const sheet = tx.sqlite.prepare("SELECT look_id FROM card WHERE id = ? AND kind = 'sheet'").get(d.card_id) as { look_id: string } | undefined;
  if (sheet !== undefined) {
    // V4-T10 (DL-115): a sheet draft finalizes into a full-size sheet; the draft image is the primary reference, `resolution` is ignored.
    if (sheetCtx === undefined) throw bad('a sheet draft is finalized through take.finalize');
    const manifest = d.model_id === null ? undefined : catalog.get(d.model_id);
    if (manifest === undefined) throw kineError('model_unavailable', `unknown model ${d.model_id ?? ''}`, { at: now });
    if (manifest.modality !== 'image' || manifest.capabilities.refs.images < 1) throw bad(`${manifest.displayName} cannot use a reference image`);
    const primary = sourceTakeImage(tx.sqlite, sheet.look_id, d.id, now);
    const prompt = (JSON.parse(d.request_json) as { prompt?: string }).prompt ?? '';
    const made = createSheetTake(sheetCtx, project as OpenProject, tx, { lookId: sheet.look_id, prompt, modelId: manifest.id, kind: 'final', parentTakeId: d.id, references: [primary] });
    return { takeId: made.takeIds[0]!, draftTakeId: d.id, cardId: made.cardId, outcome: 'submitted' };
  }
  if (d.shot_id === null || d.shot_status !== 'approved' || d.selected !== d.id) throw bad(`take ${d.id} is not the approved take of its shot`);
  const manifest = d.model_id === null ? undefined : catalog.get(d.model_id);
  if (manifest === undefined) throw kineError('model_unavailable', `unknown model ${d.model_id ?? ''}`, { at: now });
  const finals = manifest.capabilities.draft.finalResolutions ?? [];
  if (manifest.capabilities.draft.kind !== 'native' || finals.length === 0) throw bad(`${manifest.displayName} has no finalize step`);
  const resolution = input.resolution ?? finals[0]!;
  if (!finals.includes(resolution)) throw bad(`finalize resolution must be one of ${finals.join(', ')}`);
  const job = tx.sqlite
    .prepare('SELECT j.provider_job_id AS id, j.provider_expires_at AS expires_at FROM job j JOIN attempt a ON a.id = j.attempt_id WHERE a.take_id = ? AND j.provider_job_id IS NOT NULL ORDER BY a.number DESC')
    .get(d.id) as { id: string; expires_at: number | null } | undefined;
  if (job === undefined) throw bad(`take ${d.id} has no provider task to finalize`);
  // 04 §6: a native draft cannot be finalized once the provider's 14-day window has passed. No take is created.
  if (job.expires_at !== null && job.expires_at <= now) throw kineError('result_expired', 'The draft has expired at the provider and can no longer be finalized', { at: now });
  const prompt = (JSON.parse(d.request_json) as { prompt?: string }).prompt ?? '';
  const card = { id: d.card_id, take_count: d.take_count };
  const { takeIds } = createTakes(tx, project, emitCtx, {
    card,
    n: 1,
    kind: 'final',
    modelId: manifest.id,
    provider: manifest.provider,
    now,
    requestFor: (number) => ({
      prompt,
      modelId: manifest.id,
      provider: manifest.provider,
      durationSec: d.duration_sec,
      // Finalize resends nothing but the draft id and the resolution (06 §3.1, SE-3).
      settings: { resolution, draft_task_id: job.id },
      relPath: takeRelPath({ sceneFolder: d.scene_folder ?? '', shotFolder: d.shot_folder ?? '', number, kind: 'final', resolution, modelId: manifest.id }),
    }),
  });
  const takeId = takeIds[0]!;
  tx.sqlite.prepare('UPDATE take SET parent_take_id = ? WHERE id = ?').run(d.id, takeId);
  project.events.emit([{ type: 'take.upserted', entityId: takeId, data: { parent_take_id: d.id } }], emitCtx);
  return { takeId, draftTakeId: d.id, cardId: d.card_id, outcome: 'submitted' };
}

/** A ready final take of an approved shot becomes the selected, approved take; the shot stays approved (A-8). */
export function selectFinalOnReady(sqlite: OpenProject['db']['sqlite'], events: OpenProject['events'], takeId: string, now: number): void {
  const t = sqlite
    .prepare(
      `SELECT t.card_id, t.kind, t.parent_take_id, s.status AS shot_status FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN shot s ON s.id = c.shot_id WHERE t.id = ?`,
    )
    .get(takeId) as { card_id: string; kind: string; parent_take_id: string | null; shot_status: string | null } | undefined;
  if (t === undefined || t.kind !== 'final' || t.parent_take_id === null || t.shot_status !== 'approved') return;
  const before = sqlite.prepare('SELECT id FROM take WHERE card_id = ? AND approved_at IS NOT NULL AND id <> ?').all(t.card_id, takeId) as { id: string }[];
  sqlite.prepare('UPDATE take SET approved_at = NULL WHERE card_id = ? AND id <> ?').run(t.card_id, takeId);
  sqlite.prepare('UPDATE take SET approved_at = ? WHERE id = ?').run(now, takeId);
  sqlite.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(takeId, t.card_id);
  events.emit([
    ...before.map((b) => ({ type: 'take.upserted' as const, entityId: b.id, data: { approved_at: null } })),
    { type: 'take.upserted' as const, entityId: takeId, data: { approved_at: now } },
    { type: 'card.upserted' as const, entityId: t.card_id, data: { selected_take_id: takeId } },
  ]);
}
