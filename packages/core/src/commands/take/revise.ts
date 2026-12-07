// take.revise (DL-99 (4)): a new take on the same card from the chosen issues, through `createTakes` and the normal tracker
// (credits, retries, pause unchanged). The source params and refs are kept; only the parts the issues name change.
// Sheet cards go through the `sheet.revise` path (S19). `reviseTake` is also what `attempt.retry {changes}` calls.
import { TakeRevisePayloadSchema, TakeReviseResultSchema, type TakeReviseOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { createTakes } from '../../domain/generate-takes';
import { takeLabel, type TakeKind } from '../../domain/take';
import { TAKE_REVISE_STEP_ID, type TakeReviseInput } from '../../llm/steps/take-revise';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';
import { type LessonsForKey } from '../../lessons/lessons-for';
import type { OpenProject } from '../../project/service';
import { reviseSheet } from '../sheet/revise';

export interface ReviseTakeInput {
  fromTakeId: string;
  issueIds: string[];
  /** DL-100 (4): `false` sends no lessons to Claude and records `[]`; the flag is also stored on the new take's request. */
  withLessons: boolean;
  /** `attempt.retry {changes}`: the edits are applied as given and Claude is not asked. */
  changes?: Record<string, unknown>;
  /** Edited issue text (DL-99 (3)); stored on `issue.note` before the work starts, then used as the fix text. */
  issueEdits?: { issueId: string; note: string }[];
}

interface SourceRow {
  id: string; card_id: string; kind: string; model_id: string | null; provider: string | null; request_json: string;
  card_kind: string; node_id: string; look_id: string | null; take_count: number;
}
interface IssueRow { id: string; category: string | null; description: string | null; fix_instruction: string | null; note: string | null; edited?: boolean }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A new file name for take `number`: swap the `T01` label, else add `_r<number>` before the extension. */
function nextRelPath(relPath: string, number: number): string {
  const slash = relPath.lastIndexOf('/') + 1;
  const dir = relPath.slice(0, slash);
  const base = relPath.slice(slash);
  if (/T\d+(?=_)/.test(base)) return dir + base.replace(/T\d+(?=_)/, takeLabel(number));
  const dot = base.lastIndexOf('.');
  return dot < 0 ? `${dir}${base}_r${number}` : `${dir}${base.slice(0, dot)}_r${number}${base.slice(dot)}`;
}

/** The generation key of the source take's card: its look, the subjects of the chosen issues, its model and card kind. */
function generationKey(sqlite: OpenProject['db']['sqlite'], filmId: string, src: SourceRow, issues: IssueRow[]): LessonsForKey {
  const subjectIds = new Set<string>();
  for (const i of issues) {
    const row = sqlite.prepare('SELECT subject_ids_json FROM issue WHERE id = ?').get(i.id) as { subject_ids_json: string } | undefined;
    try {
      for (const s of JSON.parse(row?.subject_ids_json ?? '[]') as unknown[]) if (typeof s === 'string') subjectIds.add(s);
    } catch { /* an unreadable list names no subject */ }
  }
  return { filmId, subjectIds: [...subjectIds], lookIds: src.look_id === null ? [] : [src.look_id], modelId: src.model_id, cardKind: src.card_kind };
}

export async function reviseTake(ctx: HandlerCtx, input: ReviseTakeInput): Promise<{ takeId: string }> {
  const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
  const open = openUnlockedProject(ctx);
  const sqlite = open.db.sqlite;
  const src = sqlite
    .prepare(
      `SELECT t.id, t.card_id, t.kind, t.model_id, t.provider, t.request_json, c.kind AS card_kind, c.node_id, c.look_id, c.take_count
       FROM take t JOIN card c ON c.id = t.card_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
    )
    .get(input.fromTakeId) as SourceRow | undefined;
  if (src === undefined) throw bad(`unknown take ${input.fromTakeId}`);
  if (src.model_id === null || src.provider === null) throw bad(`take ${src.id} has no model`);

  const issues: IssueRow[] = [];
  for (const id of input.issueIds) {
    const row = sqlite.prepare('SELECT id, category, description, fix_instruction, note FROM issue WHERE id = ? AND take_id = ?').get(id, src.id) as IssueRow | undefined;
    if (row === undefined) throw bad(`issue ${id} is not an issue of take ${src.id}`);
    issues.push(row);
  }
  // Node-first: the edited text is stored before any work starts, then the revise reads the stored rows.
  const edits = input.issueEdits ?? [];
  for (const e of edits) if (!input.issueIds.includes(e.issueId)) throw bad(`issue ${e.issueId} is edited but not chosen`);
  if (edits.length > 0) {
    open.tx((tx) => {
      for (const e of edits) tx.sqlite.prepare('UPDATE issue SET note = ? WHERE id = ?').run(e.note, e.issueId);
    });
    for (const e of edits) {
      const row = issues.find((i) => i.id === e.issueId)!;
      row.note = e.note;
      row.edited = true;
    }
  }
  const fixText = (i: IssueRow): string => (i.edited === true ? (i.note ?? '') : (i.fix_instruction ?? i.description ?? ''));
  if (issues.length === 0 && input.changes === undefined) throw bad('choose at least one issue');
  const fixes = issues.map(fixText).filter((s) => s.trim() !== '');
  if (input.changes === undefined && fixes.length === 0) throw bad('the chosen issues have no fix instruction; analyse them first');

  const markResolved = (takeId: string) => {
    for (const i of issues) sqlite.prepare('UPDATE issue SET resolved_by_take_id = ? WHERE id = ?').run(takeId, i.id);
  };

  if (src.card_kind === 'sheet' && src.look_id !== null && input.changes === undefined) {
    const out = await reviseSheet(ctx, { lookId: src.look_id, fromTakeId: src.id, instruction: fixes.join('\n'), mode: 'revise' });
    markResolved(out.takeId);
    emitTake(open, ctx, out.takeId);
    return out;
  }

  const manifest = ctx.engine.get('catalog').get(src.model_id);
  if (manifest === undefined) throw bad(`unknown model ${src.model_id}`);
  const request = JSON.parse(src.request_json) as Record<string, unknown>;
  const sourceSettings = isRecord(request['settings']) ? request['settings'] : {};
  const sourcePrompt = typeof request['prompt'] === 'string' ? request['prompt'] : '';

  let revised: { prompt?: string; spec?: Record<string, unknown> };
  let reviseRunId: string | undefined;
  if (input.changes !== undefined) {
    const c = input.changes;
    const spec = isRecord(c['settings']) ? c['settings'] : isRecord(c['spec']) ? c['spec'] : undefined;
    revised = { ...(typeof c['prompt'] === 'string' ? { prompt: c['prompt'] } : {}), ...(spec !== undefined ? { spec } : {}) };
  } else {
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const stepInput: TakeReviseInput = {
      nodeId: src.node_id,
      cardKind: src.card_kind,
      sourcePrompt,
      sourceSpec: sourceSettings,
      issues: issues.map((i) => ({ category: i.category, description: i.edited === true ? i.note : i.description, fixInstruction: fixText(i) })),
      capability: { id: manifest.id, modality: manifest.modality, capabilities: manifest.capabilities, params: manifest.params } as Record<string, unknown>,
    };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: TAKE_REVISE_STEP_ID, nodeId: src.node_id, input: stepInput, lessons: input.withLessons ? generationKey(sqlite, open.id, src, issues) : false },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    revised = result.output as TakeReviseOutput;
    reviseRunId = result.runId;
  }
  if (revised.prompt === undefined && revised.spec === undefined) throw bad('nothing to change');
  // Only keys the card's model declares may change (capability card).
  if (revised.spec !== undefined) {
    const known = new Set(manifest.params.map((p) => p.key));
    for (const k of Object.keys(revised.spec)) if (!known.has(k)) throw bad(`${manifest.displayName} has no setting "${k}"`);
  }

  const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
  return open.tx((tx) => {
    const { takeIds } = createTakes(tx, open, emitCtx, {
      card: { id: src.card_id, take_count: src.take_count },
      n: 1,
      kind: src.kind as TakeKind,
      modelId: src.model_id!,
      provider: src.provider!,
      now: ctx.now,
      parentTakeId: src.id,
      requestFor: (number) => ({
        ...request,
        ...(revised.prompt !== undefined ? { prompt: revised.prompt } : {}),
        settings: { ...sourceSettings, ...(revised.spec ?? {}) },
        ...(typeof request['relPath'] === 'string' ? { relPath: nextRelPath(request['relPath'], number) } : {}),
        revise: { fromTakeId: src.id, issueIds: input.issueIds, withLessons: input.withLessons, ...(reviseRunId !== undefined ? { runId: reviseRunId } : {}) },
      }),
    });
    const takeId = takeIds[0]!;
    for (const i of issues) tx.sqlite.prepare('UPDATE issue SET resolved_by_take_id = ? WHERE id = ?').run(takeId, i.id);
    return { takeId };
  });
}

function emitTake(open: ReturnType<typeof openUnlockedProject>, ctx: HandlerCtx, takeId: string): void {
  open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: {} }], {
    ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
    clientId: ctx.client.id,
  });
}

export const command = defineCommand({
  type: 'take.revise',
  payload: TakeRevisePayloadSchema,
  result: TakeReviseResultSchema,
  stream: 'project',
  handle: (ctx, payload) => reviseTake(ctx, payload),
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
