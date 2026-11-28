// Field-level selectors for the sheet node (13 §4, Q-1-106): every view is primitives only, so `useShallow` keeps the old
// object while none of them changed and one `look.upserted` re-renders exactly that look's row.
import type { KineState } from '../store/types';

interface Entity {
  [k: string]: unknown;
}

const byKey = new WeakMap<object, Map<string, Map<string, string[]>>>();

/** ids of `map` grouped by the value of `field`, one index per (map object, field); rebuilt only when that map changes. */
function groupBy(map: Record<string, unknown> | undefined, field: string, keep?: (e: Entity) => boolean): Map<string, string[]> {
  if (map === undefined) return new Map();
  const tag = keep === undefined ? field : `${field}:${keep.name}`;
  let perMap = byKey.get(map);
  if (perMap === undefined) byKey.set(map, (perMap = new Map()));
  let idx = perMap.get(tag);
  if (idx === undefined) {
    idx = new Map();
    for (const [id, e] of Object.entries(map).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      const ent = e as Entity;
      const k = ent[field];
      if (typeof k !== 'string' || (keep !== undefined && !keep(ent))) continue;
      const list = idx.get(k);
      if (list === undefined) idx.set(k, [id]);
      else list.push(id);
    }
    perMap.set(tag, idx);
  }
  return idx;
}

const isSheetCard = (c: Entity): boolean => c['kind'] === 'sheet';

/** The subject a sheet node shows (`subject.node_id`), or ''. */
export function subjectIdForNode(s: KineState, nodeId: string): string {
  for (const [id, sub] of Object.entries(s.entities['subjects'] ?? {})) if ((sub as Entity)['node_id'] === nodeId) return id;
  return '';
}

/** Look ids of a subject in creation (ULID) order, joined with `,` so the selector result is a primitive. */
export function lookIdsKey(s: KineState, subjectId: string): string {
  return (groupBy(s.entities['looks'], 'subject_id').get(subjectId) ?? []).join(',');
}

export function sheetCardId(s: KineState, lookId: string): string {
  return groupBy(s.entities['cards'], 'look_id', isSheetCard).get(lookId)?.[0] ?? '';
}

export function identityIdForLook(s: KineState, lookId: string): string {
  const ids = groupBy(s.entities['identities'], 'look_id').get(lookId) ?? [];
  return ids.find((id) => (s.entities['identities']?.[id] as Entity)['provider'] === 'byteplus') ?? '';
}

export interface LookView {
  name: string;
  description: string;
  lockedAt: number | null;
  lockedAssetId: string;
  subjectId: string;
  cardId: string;
  currentTakeId: string;
  identityStatus: string;
  identityError: string;
}

export function selectLookView(s: KineState, lookId: string): LookView {
  const look = s.entities['looks']?.[lookId] as Entity | undefined;
  const cardId = sheetCardId(s, lookId);
  const card = s.entities['cards']?.[cardId] as Entity | undefined;
  const identity = s.entities['identities']?.[identityIdForLook(s, lookId)] as Entity | undefined;
  const err = identity?.['error'] as { message?: string } | null | undefined;
  return {
    name: typeof look?.['name'] === 'string' ? look['name'] : '',
    description: typeof look?.['description'] === 'string' ? look['description'] : '',
    lockedAt: typeof look?.['locked_at'] === 'number' ? look['locked_at'] : null,
    lockedAssetId: typeof look?.['locked_sheet_asset_id'] === 'string' ? look['locked_sheet_asset_id'] : '',
    subjectId: typeof look?.['subject_id'] === 'string' ? look['subject_id'] : '',
    cardId,
    currentTakeId: typeof card?.['current_take_id'] === 'string' ? card['current_take_id'] : '',
    identityStatus: typeof identity?.['status'] === 'string' ? identity['status'] : '',
    identityError: err?.message ?? '',
  };
}

export interface TakeOption {
  id: string;
  number: number;
  assetId: string;
}

/** Ready takes of a sheet card (a take with an output asset), oldest first. */
export function readyTakes(takes: Record<string, unknown> | undefined, cardId: string): TakeOption[] {
  if (cardId === '') return [];
  const out: TakeOption[] = [];
  for (const id of groupBy(takes, 'card_id').get(cardId) ?? []) {
    const t = takes?.[id] as Entity;
    if (t['status'] === 'ready' && typeof t['output_asset_id'] === 'string') out.push({ id, number: typeof t['number'] === 'number' ? t['number'] : 0, assetId: t['output_asset_id'] });
  }
  return out.sort((a, b) => a.number - b.number);
}

/** "Register for Seedance" needs saved, valid BytePlus Access Key credentials (Q-2-5, Q-2-53). */
export function registrationAvailable(s: KineState): boolean {
  return s.app.providers.some((p) => p.provider === 'byteplus' && p.kind === 'access_key' && p.status === 'valid');
}
