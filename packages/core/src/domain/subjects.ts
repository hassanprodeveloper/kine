// Subjects and looks (02 §3; Q-2-12, Q-2-44): node-first creation of a subject's sheet node, its first look "Variant 1" (DL-85) and the
// look's `sheet` card, all inside the caller's transaction. Folders are created by the caller after the commit (Q-2-14).
import { ulid } from 'ulid';
import { ALL_DESIGN_KEYS, DESIGN_FIELDS, SUBJECT_FIELD_KEYS, type DesignKey, type SubjectFields, type SubjectKind, type VariantKind } from '@kine/schema';
import { kineError } from '../errors';
import type { EmitInput } from '../events/log';
import type { ProjectTx } from '../project/hooks';
import { sheetFolderRel } from '../storage/sheet-path';
import { slugify, uniqueSlug } from '../storage/slug';
import { ELEMENTS_NODE_POS } from './layout';
import { ensureNode } from './node';

export interface SubjectCtx {
  now: number;
  /** Persists in the caller's transaction and stages the events (EventLog.emit). */
  emit(inputs: EmitInput[]): unknown;
}

export type FieldInput = Partial<Record<(typeof SUBJECT_FIELD_KEYS)[number] | DesignKey, string | null>>;

/** One user-written field: blank or null is a missing field (Q-2-10), any text is present. */
const userField = (v: string | null | undefined): SubjectFields[string] => {
  const value = v === undefined || v === null || v.trim() === '' ? null : v;
  return { value, source: 'user', missing: value === null };
};

/** Refuses a design key that is not in the subject's kind (V4-T01): `invalid_request`, message prefix `design_key:`. */
export function assertDesignKeys(kind: SubjectKind, edits: FieldInput, at: number): void {
  const allowed = new Set<string>(DESIGN_FIELDS[kind]);
  for (const k of ALL_DESIGN_KEYS) if (edits[k] !== undefined && !allowed.has(k)) throw kineError('invalid_request', `design_key: ${k} is not a ${kind} field`, { at });
}

/** Every extraction key, user-written (a manually created subject, Q-2-12), plus the design keys given. */
export function userFields(input: FieldInput): SubjectFields {
  const out: SubjectFields = Object.fromEntries(SUBJECT_FIELD_KEYS.map((k) => [k, userField(input[k])]));
  for (const k of ALL_DESIGN_KEYS) if (input[k] !== undefined) out[k] = userField(input[k]);
  return out;
}

/** `existing` with the keys present in `edits` replaced by user-written fields (user edits: source `user`). */
export function applyFieldEdits(existing: SubjectFields, edits: FieldInput): SubjectFields {
  const out: SubjectFields = { ...existing };
  for (const k of [...SUBJECT_FIELD_KEYS, ...ALL_DESIGN_KEYS]) if (edits[k] !== undefined) out[k] = userField(edits[k]);
  return out;
}

export interface CreatedLook {
  lookId: string;
  cardId: string;
  slug: string;
  /** Project-relative folder to create after commit. */
  sheetFolder: string;
}

export interface CreatedSubject extends CreatedLook {
  subjectId: string;
  nodeId: string;
}

interface SubjectRef {
  slug: string;
  kind: SubjectKind;
  node_id: string;
}

const liveSubject = (tx: ProjectTx, subjectId: string): SubjectRef => {
  const s = tx.sqlite.prepare('SELECT slug, kind, node_id FROM subject WHERE id = ? AND deleted_at IS NULL').get(subjectId) as SubjectRef | undefined;
  if (s === undefined) throw kineError('invalid_request', `unknown subject ${subjectId}`);
  return s;
};

/** Looks of one subject (slugs are unique within it, case-insensitively, 10 §2) and its `sheet` card. */
export function createLook(
  tx: ProjectTx,
  ctx: SubjectCtx,
  input: { subjectId: string; name: string; description?: string; derivedFromLookId?: string | null; variantKind?: VariantKind | null },
): CreatedLook {
  const subject = liveSubject(tx, input.subjectId);
  const taken = (tx.sqlite.prepare('SELECT slug FROM look WHERE subject_id = ?').all(input.subjectId) as { slug: string }[]).map((r) => r.slug);
  const slug = uniqueSlug(slugify(input.name), taken);
  const lookId = ulid(ctx.now);
  const cardId = ulid(ctx.now);
  const description = input.description ?? '';
  const derived = input.derivedFromLookId ?? null;
  const variantKind = input.variantKind ?? null;
  tx.sqlite
    .prepare('INSERT INTO look (id, subject_id, name, slug, description, derived_from_look_id, variant_kind) VALUES (?,?,?,?,?,?,?)')
    .run(lookId, input.subjectId, input.name, slug, description, derived, variantKind);
  tx.sqlite.prepare("INSERT INTO card (id, node_id, kind, look_id, take_count) VALUES (?, ?, 'sheet', ?, 0)").run(cardId, subject.node_id, lookId);
  ctx.emit([
    {
      type: 'look.upserted',
      entityId: lookId,
      data: {
        subject_id: input.subjectId,
        name: input.name,
        slug,
        description,
        locked_sheet_asset_id: null,
        locked_at: null,
        voice_ref_asset_id: null,
        derived_from_look_id: derived,
        panel_crops: null,
        variant_kind: variantKind,
      },
    },
    {
      type: 'card.upserted',
      entityId: cardId,
      data: { node_id: subject.node_id, kind: 'sheet', look_id: lookId, shot_id: null, selected_take_id: null, current_take_id: null, take_count: 0 },
    },
  ]);
  return { lookId, cardId, slug, sheetFolder: sheetFolderRel({ kind: subject.kind, subjectSlug: subject.slug, lookSlug: slug }) };
}

/**
 * The project's one Elements node (`elements:root`, DL-70) comes first because `card.node_id` is NOT NULL; then the subject, its first look "Variant 1" (DL-85) and that look's `sheet` card (Q-2-12). Slugs are unique per kind among all
 * subjects, soft-deleted ones included (their folders stay, 10 §1).
 */
export function ensureElementsNode(tx: ProjectTx, ctx: SubjectCtx): { nodeId: string } {
  const { nodeId } = ensureNode(tx, ctx, {
    type: 'elements',
    canvas: 'root',
    refId: null,
    idemKey: 'elements:root',
    ...ELEMENTS_NODE_POS,
    state: 'ready',
  });
  return { nodeId };
}

export function createSubjectWithDefaultLook(
  tx: ProjectTx,
  ctx: SubjectCtx,
  input: { kind: SubjectKind; name: string; fields: SubjectFields },
): CreatedSubject {
  const taken = (tx.sqlite.prepare('SELECT slug FROM subject WHERE kind = ?').all(input.kind) as { slug: string }[]).map((r) => r.slug);
  const slug = uniqueSlug(slugify(input.name), taken);
  const subjectId = ulid(ctx.now);
  const { nodeId } = ensureElementsNode(tx, ctx);
  tx.sqlite
    .prepare('INSERT INTO subject (id, kind, name, slug, fields_json, node_id) VALUES (?,?,?,?,?,?)')
    .run(subjectId, input.kind, input.name, slug, JSON.stringify(input.fields), nodeId);
  ctx.emit([{ type: 'subject.upserted', entityId: subjectId, data: { kind: input.kind, name: input.name, slug, fields: input.fields, node_id: nodeId } }]);
  const look = createLook(tx, ctx, { subjectId, name: 'Variant 1' });
  return { subjectId, nodeId, ...look };
}

/** Links a scene to the subjects in it (`scene_subject`); returns how many links are new. An approved scene is `locked` (W19). */
export function linkSceneSubjects(tx: ProjectTx, ctx: SubjectCtx, input: { sceneId: string; subjectIds: readonly string[] }): number {
  const scene = tx.sqlite.prepare('SELECT approved_at AS a FROM scene WHERE id = ?').get(input.sceneId) as { a: number | null } | undefined;
  if (scene === undefined) throw kineError('invalid_request', `unknown scene ${input.sceneId}`, { at: ctx.now });
  if (scene.a !== null) throw kineError('locked', 'the scene is approved: its subjects cannot change', { at: ctx.now });
  const insert = tx.sqlite.prepare('INSERT OR IGNORE INTO scene_subject (scene_id, subject_id) VALUES (?, ?)');
  let added = 0;
  for (const subjectId of new Set(input.subjectIds)) {
    liveSubject(tx, subjectId);
    added += insert.run(input.sceneId, subjectId).changes;
  }
  return added;
}

/** Number of `shot_look` rows that use the subject (any of its looks). */
export const subjectUsage = (tx: ProjectTx, subjectId: string): number =>
  (tx.sqlite.prepare('SELECT COUNT(*) AS c FROM shot_look WHERE subject_id = ?').get(subjectId) as { c: number }).c;

/** Approved scenes that use the subject as a character, prop or location (W19: approved scene content is immutable). */
export const approvedScenesUsing = (tx: ProjectTx, subjectId: string): number =>
  (
    tx.sqlite
      .prepare(
        `SELECT COUNT(*) AS c FROM scene s WHERE s.approved_at IS NOT NULL
         AND (s.location_subject_id = ? OR EXISTS (SELECT 1 FROM scene_subject ss WHERE ss.scene_id = s.id AND ss.subject_id = ?))`,
      )
      .get(subjectId, subjectId) as { c: number }
  ).c;

/** What uses the look: `shot_look` rows, and approved scenes that froze it in `scene_subject.look_id` (W14, rule A-6). */
export const lookUse = (tx: ProjectTx, lookId: string): { shots: number; scenes: number } => ({
  shots: (tx.sqlite.prepare('SELECT COUNT(*) AS c FROM shot_look WHERE look_id = ?').get(lookId) as { c: number }).c,
  scenes: (
    tx.sqlite
      .prepare('SELECT COUNT(*) AS c FROM scene_subject ss JOIN scene s ON s.id = ss.scene_id WHERE ss.look_id = ? AND s.approved_at IS NOT NULL')
      .get(lookId) as { c: number }
  ).c,
});
