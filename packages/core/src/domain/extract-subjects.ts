// Persisting extracted subjects (08 §7 `subjects[]`, Q-2-10..12, R-P1a, R-P2): subjects, their sheet nodes / default
// looks / sheet cards, scene links, scene locations and `dialogue_line` rows, all in the caller's transaction.
// Nothing is invented: a name a scene mentions that `subjects[]` lacks becomes a name-only subject.
import { ulid } from 'ulid';
import { SUBJECT_FIELD_KEYS, type ExtractedScene, type ScriptExtractOutput, type SubjectFields, type SubjectKind } from '@kine/schema';
import type { ProjectTx } from '../project/hooks';
import { createSubjectWithDefaultLook, ensureElementsNode, linkSceneSubjects, type SubjectCtx } from './subjects';
import { orderKeysBetween } from './order-key';

export interface NormalizedSubject {
  kind: SubjectKind;
  name: string;
  fields: SubjectFields;
}

/** Case-insensitive match key on the trimmed name (Q-2-11), per kind. */
const keyOf = (kind: SubjectKind, name: string): string => `${kind}:${name.trim().toLowerCase()}`;

const nameOnlyFields = (): SubjectFields => Object.fromEntries(SUBJECT_FIELD_KEYS.map((k) => [k, { value: null, source: 'script' as const, missing: true }]));

/**
 * `subjects[]` plus every name the scenes use (characters, dialogue speakers -> character; location -> location),
 * each once. `missing` is `value === null` computed here, never the model's list (Q-2-10).
 */
export function extractSubjects(output: ScriptExtractOutput): NormalizedSubject[] {
  const result = new Map<string, NormalizedSubject>();
  for (const s of output.subjects) {
    const name = s.name.trim();
    if (name === '') continue;
    const key = keyOf(s.kind, name);
    const inferred = new Set(s.inferred ?? []);
    const fields: SubjectFields = Object.fromEntries(
      SUBJECT_FIELD_KEYS.map((k) => [k, { value: s[k], source: s[k] !== null && inferred.has(k) ? ('inferred' as const) : ('script' as const), missing: s[k] === null }]),
    );
    const prev = result.get(key);
    if (prev === undefined) {
      result.set(key, { kind: s.kind, name, fields });
      continue;
    }
    for (const k of SUBJECT_FIELD_KEYS) if (prev.fields[k]!.value === null && fields[k]!.value !== null) prev.fields[k] = fields[k]!;
  }
  const ensure = (kind: SubjectKind, raw: string): void => {
    const name = raw.trim();
    if (name === '') return;
    const key = keyOf(kind, name);
    if (!result.has(key)) result.set(key, { kind, name, fields: nameOnlyFields() });
  };
  for (const sc of [...output.scenes].sort((a, b) => a.number - b.number)) {
    for (const c of sc.characters) ensure('character', c);
    for (const d of sc.dialogue) ensure('character', d.speaker);
    if (sc.location !== null) ensure('location', sc.location);
  }
  return [...result.values()];
}

export interface PersistedSubjects {
  subjectIds: string[];
  dialogueIds: string[];
}

/** `scenes` are the inserted scene rows with their extracted scene, in script order. */
export function persistSubjects(
  tx: ProjectTx,
  ctx: SubjectCtx,
  normalized: readonly NormalizedSubject[],
  scenes: readonly { id: string; scene: ExtractedScene }[],
): PersistedSubjects {
  ensureElementsNode(tx, ctx);
  const ids = new Map<string, string>();
  // Idempotent (W10): a subject that already exists (same kind, case-insensitive name) is reused, never created twice.
  const existing = tx.sqlite.prepare('SELECT id, kind, name FROM subject').all() as { id: string; kind: SubjectKind; name: string }[];
  for (const e of existing) ids.set(keyOf(e.kind, e.name), e.id);
  for (const s of normalized) {
    if (ids.has(keyOf(s.kind, s.name))) continue;
    const created = createSubjectWithDefaultLook(tx, ctx, { kind: s.kind, name: s.name, fields: s.fields });
    ids.set(keyOf(s.kind, s.name), created.subjectId);
  }
  const idOf = (kind: SubjectKind, name: string): string | undefined => ids.get(keyOf(kind, name));
  const dialogueIds: string[] = [];
  const insertLine = tx.sqlite.prepare('INSERT INTO dialogue_line (id, scene_id, shot_id, speaker_subject_id, order_key, text, parenthetical) VALUES (?,?,NULL,?,?,?,?)');
  for (const { id: sceneId, scene } of scenes) {
    const linked = new Set<string>();
    for (const c of scene.characters) {
      const sid = idOf('character', c);
      if (sid !== undefined) linked.add(sid);
    }
    for (const d of scene.dialogue) {
      const sid = idOf('character', d.speaker);
      if (sid !== undefined) linked.add(sid);
    }
    const locationId = scene.location === null ? undefined : idOf('location', scene.location);
    if (locationId !== undefined) {
      linked.add(locationId);
      tx.sqlite.prepare('UPDATE scene SET location_subject_id = ? WHERE id = ?').run(locationId, sceneId);
      ctx.emit([{ type: 'scene.upserted', entityId: sceneId, data: { location_subject_id: locationId } }]);
    }
    linkSceneSubjects(tx, ctx, { sceneId, subjectIds: [...linked] });
    const keys = orderKeysBetween(null, null, scene.dialogue.length);
    scene.dialogue.forEach((d, i) => {
      const speaker = idOf('character', d.speaker);
      if (speaker === undefined) throw new Error(`dialogue speaker "${d.speaker}" has no character subject`); // extractSubjects makes every speaker a subject (R-P2)
      const lineId = ulid(ctx.now);
      insertLine.run(lineId, sceneId, speaker, keys[i], d.text, d.parenthetical);
      dialogueIds.push(lineId);
    });
  }
  return { subjectIds: normalized.map((n) => ids.get(keyOf(n.kind, n.name))!), dialogueIds };
}
