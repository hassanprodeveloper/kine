// Shared take creation (Q-2-45): the take + first attempt (`waiting`) rows, their events and the card update, inside the
// caller's transaction. `card.generate` (shots) and `sheet.generate` (sheets) both call it; the tracker reacts to the
// committed `attempt.updated` (Q-1-40). The job row is written later, in the submit transaction (07 §8).
import { ulid } from 'ulid';
import { findDeduped, intentKey, type Intent } from '../commands/dedupe';
import type { EmitContext } from '../events/log';
import type { ProjectTx } from '../project/hooks';
import type { OpenProject } from '../project/service';
import { syncShotStage } from '../stages/shot-stage';
import type { TakeKind } from './take';

export interface CreateTakesInput {
  card: { id: string; take_count: number };
  n: number;
  kind: TakeKind;
  modelId: string;
  provider: string;
  now: number;
  /** DL-98: the take this one revises (`parent_take_id`). */
  parentTakeId?: string | null;
  /** The `request_json` object of take `number` (variant `variantIndex`). */
  requestFor(number: number, variantIndex: number): unknown;
  /** V2-T07: when set, a live take of the same intent is returned instead of creating new ones. */
  intent?: Omit<Intent, 'modelId'>;
  /** V2-T07: skip the dedupe lookup (explicit spend). */
  force?: boolean | undefined;
}

export function createTakes(
  tx: ProjectTx,
  project: Pick<OpenProject, 'events' | 'id'>,
  emitCtx: EmitContext,
  { card, n, kind, modelId, provider, now, requestFor, parentTakeId = null, intent, force }: CreateTakesInput,
): { takeIds: string[]; deduped?: true } {
  const key = intent === undefined ? undefined : intentKey({ ...intent, modelId });
  if (key !== undefined && force !== true) {
    const hit = findDeduped(tx.sqlite, card.id, key);
    if (hit.length > 0) return { takeIds: hit, deduped: true };
  }
  const max = tx.sqlite.prepare('SELECT COALESCE(MAX(number), 0) AS m FROM take WHERE card_id = ?').get(card.id) as { m: number };
  const takeIds: string[] = [];
  const insertTake = tx.sqlite.prepare(
    'INSERT INTO take (id, card_id, number, variant_index, kind, parent_take_id, model_id, provider, request_json, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
  );
  const insertAttempt = tx.sqlite.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?,?,1,'user','waiting',?)");
  for (let i = 0; i < n; i++) {
    const number = max.m + 1 + i;
    const takeId = ulid(now);
    const attemptId = ulid(now);
    insertTake.run(takeId, card.id, number, i, kind, parentTakeId, modelId, provider, JSON.stringify(key === undefined ? requestFor(number, i) : { ...(requestFor(number, i) as object), intentKey: key }), 'waiting', now);
    insertAttempt.run(attemptId, takeId, now);
    takeIds.push(takeId);
    project.events.emit(
      [
        { type: 'take.upserted', entityId: takeId, data: { card_id: card.id, number, variant_index: i, kind, parent_take_id: parentTakeId, model_id: modelId, provider, status: 'waiting', output_asset_id: null, created_at: now, finished_at: null } },
        { type: 'attempt.updated', entityId: attemptId, data: { take_id: takeId, number: 1, trigger: 'user', state: 'waiting', pause_reason: null, error: null, auto_retry_count: 0, next_retry_at: null, created_at: now, submitted_at: null, finished_at: null } },
      ],
      emitCtx,
    );
  }
  const current = takeIds[takeIds.length - 1]!;
  const takeCount = card.take_count + n;
  tx.sqlite.prepare('UPDATE card SET current_take_id = ?, take_count = ? WHERE id = ?').run(current, takeCount, card.id);
  project.events.emit([{ type: 'card.upserted', entityId: card.id, data: { current_take_id: current, take_count: takeCount } }], emitCtx);
  const shot = tx.sqlite.prepare('SELECT shot_id AS s FROM card WHERE id = ?').get(card.id) as { s: string | null };
  if (shot.s !== null) syncShotStage(tx, { projectId: project.id, now, emit: (i) => project.events.emit(i, emitCtx) }, shot.s, 'start');
  return { takeIds };
}
