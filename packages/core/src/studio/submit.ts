// studio.generate engine (16 §6, H7, H8, H13, H14): node-first, then refine, then the tracker.
//   phase 1 (one tx): submission + `studio` card + n takes + n attempts (`waiting`), request_json holding the raw prompt.
//                     With refine on, the attempts' `attempt.updated` is HELD: the tracker reacts to that committed event
//                     (Q-1-40), so nothing is submitted before the prompt is final.
//   phase 2 (async):  refine (`studio.refinePrompt`), then one tx writes the final prompt + refine state and releases the
//                     held events; the tracker takes over (limiter slot -> submitting -> ...).
// The engine never clears the prompt or the references (H7): they live in the renderer's draft.
import { validateRefs, type ReferenceKind, type StudioRef } from './roles';
import type { ModelManifest, StudioGeneratePayloadSchema, StudioRefinePromptInput, StudioRefinePromptOutput } from '@kine/schema';
import type * as z from 'zod';
import { ulid } from 'ulid';
import type { AttemptState } from '../domain/attempt';
import { modelShortName } from '../domain/take';
import { kineError } from '../errors';
import type { EmitContext } from '../events/log';
import { refineFallback } from '../llm/steps/studio-refine-prompt';
import type { StepRunResult } from '../llm/runner';
import type { OpenProject } from '../project/service';
import { AUTO_RETRY_CODES } from '../tracker/recover';

type StudioGeneratePayload = z.output<typeof StudioGeneratePayloadSchema>;

export type RunRefine = (input: StudioRefinePromptInput) => Promise<StepRunResult<StudioRefinePromptOutput>>;

/** Card phases in the order the card shows them (H8). The engine reaches `waiting` (limiter slot) before `submitting` (04 §3). */
export const STUDIO_DISPLAY_ORDER = ['refining', 'submitting', 'waiting', 'generating', 'downloading', 'ready'] as const;
export const STUDIO_ENGINE_ORDER = ['refining', 'waiting', 'submitting', 'generating', 'downloading', 'ready'] as const;
export const STUDIO_EXITS = ['failed', 'paused', 'unknown'] as const;

/** The option key that asks for several outputs (one take each); capped by the manifest's `variants.max`. */
export const STUDIO_COUNT_OPTION = 'count';

export interface StudioSubmitInput {
  open: Pick<OpenProject, 'tx' | 'events' | 'db'>;
  manifest: ModelManifest;
  payload: StudioGeneratePayload;
  now: number;
  emitCtx: EmitContext;
  /** Absent: refinement is unavailable (the raw prompt is sent and the card says so). */
  runRefine?: RunRefine;
}

export interface StudioSubmission {
  submissionId: string;
  cardId: string;
  takeIds: string[];
  /** Resolves when refinement finished and the attempts were released to the tracker. Never rejects. */
  done: Promise<void>;
}

interface Created {
  submissionId: string;
  cardId: string;
  nodeId: string;
  takeIds: string[];
  attemptEvents: Array<{ type: 'attempt.updated'; entityId: string; data: Record<string, unknown> }>;
  refs: StudioRef[];
  settings: Record<string, unknown>;
}

const attemptData = (takeId: string, now: number): Record<string, unknown> => ({
  take_id: takeId, number: 1, trigger: 'user', state: 'waiting', pause_reason: null, error: null, auto_retry_count: 0, next_retry_at: null, created_at: now, submitted_at: null, finished_at: null,
});

function scalarOptions(options: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(options)) if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  return out;
}

function create(i: StudioSubmitInput, hold: boolean): Created {
  const { open, manifest, payload, now, emitCtx } = i;
  if (payload.modality !== manifest.modality) throw kineError('invalid_request', `${manifest.displayName} is not ${payload.modality === 'image' ? 'an' : 'a'} ${payload.modality} model`, { at: now });
  return open.tx((tx) => {
    const assetOf = tx.sqlite.prepare("SELECT kind FROM asset WHERE id = ? AND state = 'ready'");
    const refs: StudioRef[] = payload.references.map((r) => {
      const a = assetOf.get(r.assetId) as { kind: ReferenceKind } | undefined;
      if (a === undefined) throw kineError('invalid_request', `unknown reference ${r.assetId}`, { at: now });
      return { assetId: r.assetId, kind: a.kind, role: r.role as StudioRef['role'] };
    });
    const issues = validateRefs(manifest, refs);
    if (issues.length > 0) throw kineError('invalid_request', issues[0]!.message, { at: now });
    const node = tx.sqlite.prepare("SELECT id FROM node WHERE type = 'studio' AND canvas = 'studio'").get() as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', 'the studio library is not open', { at: now });

    const settings: Record<string, unknown> = {};
    for (const p of manifest.params) if (p.default !== undefined) settings[p.key] = p.default;
    for (const [k, v] of Object.entries(payload.options)) if (k !== STUDIO_COUNT_OPTION) settings[k] = v;
    const asked = Number(payload.options[STUDIO_COUNT_OPTION] ?? 1);
    const n = Math.max(1, Math.min(Number.isFinite(asked) ? Math.floor(asked) : 1, Math.max(1, manifest.capabilities.variants.max)));

    const submissionId = ulid(now);
    const cardId = ulid(now);
    tx.sqlite.prepare("INSERT INTO card (id, node_id, kind, take_count) VALUES (?,?,'studio',0)").run(cardId, node.id);
    tx.sqlite
      .prepare('INSERT INTO studio_submission (id, card_id, modality, model_id, user_prompt, refine, refine_state, options_json, attachments_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(submissionId, cardId, payload.modality, manifest.id, payload.prompt, payload.refine ? 1 : 0, payload.refine ? 'pending' : 'skipped', JSON.stringify(payload.options), JSON.stringify(payload.references), now);
    const insertTake = tx.sqlite.prepare('INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    const insertAttempt = tx.sqlite.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?,?,1,'user','waiting',?)");
    const folder = `generations/${new Date(now).toISOString().slice(0, 7)}/${submissionId.slice(-8)}_${modelShortName(manifest.id)}`;
    const res = String(settings['resolution'] ?? settings['size'] ?? 'na').replace(/[^A-Za-z0-9]+/g, '-');
    const ext = payload.modality === 'image' ? 'png' : 'mp4';
    const request = (k: number): string =>
      JSON.stringify({ prompt: payload.prompt, modelId: manifest.id, provider: manifest.provider, settings, references: payload.references, relPath: `${folder}/T${String(k + 1).padStart(2, '0')}_standard_${res}.${ext}`, assetRole: 'take' });
    const takeIds: string[] = [];
    const events: Array<{ type: 'attempt.updated'; entityId: string; data: Record<string, unknown> }> = [];
    open.events.emit([{ type: 'card.upserted', entityId: cardId, data: { node_id: node.id, kind: 'studio', look_id: null, shot_id: null, selected_take_id: null, current_take_id: null, take_count: 0 } }], emitCtx);
    for (let k = 0; k < n; k++) {
      const takeId = ulid(now);
      const attemptId = ulid(now);
      insertTake.run(takeId, cardId, k + 1, k, 'standard', manifest.id, manifest.provider, request(k), 'waiting', now);
      insertAttempt.run(attemptId, takeId, now);
      takeIds.push(takeId);
      open.events.emit([{ type: 'take.upserted', entityId: takeId, data: { card_id: cardId, number: k + 1, variant_index: k, kind: 'standard', parent_take_id: null, model_id: manifest.id, provider: manifest.provider, status: 'waiting', output_asset_id: null, created_at: now, finished_at: null } }], emitCtx);
      const ev = { type: 'attempt.updated' as const, entityId: attemptId, data: attemptData(takeId, now) };
      if (hold) events.push(ev);
      else open.events.emit([ev], emitCtx);
    }
    tx.sqlite.prepare('UPDATE card SET current_take_id = ?, take_count = ? WHERE id = ?').run(takeIds[n - 1], n, cardId);
    open.events.emit([{ type: 'card.upserted', entityId: cardId, data: { current_take_id: takeIds[n - 1], take_count: n } }], emitCtx);
    open.events.emit([{ type: 'studio.updated', entityId: submissionId, data: { refineState: payload.refine ? 'pending' : 'skipped', refineNote: null, deletedAt: null } }], emitCtx);
    return { submissionId, cardId, nodeId: node.id, takeIds, attemptEvents: events, refs, settings };
  });
}

async function refineAndRelease(i: StudioSubmitInput, c: Created): Promise<void> {
  const { open, manifest, payload, emitCtx } = i;
  const setState = (state: string, note: string | null): void =>
    open.tx((tx) => {
      tx.sqlite.prepare('UPDATE studio_submission SET refine_state = ?, refine_note = ? WHERE id = ?').run(state, note, c.submissionId);
      open.events.emit([{ type: 'studio.updated', entityId: c.submissionId, data: { refineState: state as 'running', refineNote: note } }], emitCtx);
    });
  let fallback: ReturnType<typeof refineFallback>;
  let runId: string | null = null;
  try {
    if (i.runRefine === undefined) throw new Error('unavailable');
    setState('running', null);
    const caps = manifest.capabilities;
    const result = await i.runRefine({
      nodeId: c.nodeId,
      prompt: payload.prompt,
      modality: payload.modality,
      capabilities: {
        modelId: manifest.id,
        promptMaxChars: caps.prompt.maxChars,
        ...(caps.prompt.recommendedChars === undefined ? {} : { promptRecommendedChars: caps.prompt.recommendedChars }),
        referenceSyntax: caps.prompt.refSyntax,
        negativeMode: caps.negativePrompt,
      },
      options: scalarOptions(payload.options),
      references: c.refs.map((r) => ({ kind: r.kind, role: r.role })),
    });
    if (result.ok && result.runId !== undefined) runId = result.runId;
    fallback = refineFallback(payload.prompt, result);
  } catch {
    fallback = i.runRefine === undefined ? { state: 'skipped', prompt: payload.prompt, note: 'Claude unavailable' } : { state: 'failed', prompt: payload.prompt, note: 'Refinement failed' };
  }
  open.tx((tx) => {
    const final = fallback.prompt;
    const neg = fallback.state === 'done' ? fallback.negativePrompt : undefined;
    for (const takeId of c.takeIds) {
      const row = tx.sqlite.prepare('SELECT request_json FROM take WHERE id = ?').get(takeId) as { request_json: string };
      const req = JSON.parse(row.request_json) as Record<string, unknown>;
      req['prompt'] = final;
      if (neg !== undefined) req['negativePrompt'] = neg;
      tx.sqlite.prepare('UPDATE take SET request_json = ? WHERE id = ?').run(JSON.stringify(req), takeId);
    }
    const note = fallback.state === 'done' ? null : fallback.note;
    tx.sqlite
      .prepare('UPDATE studio_submission SET refine_state = ?, refine_note = ?, refined_prompt = ?, llm_run_id = ? WHERE id = ?')
      .run(fallback.state, note, fallback.state === 'done' ? final : null, runId, c.submissionId);
    open.events.emit([{ type: 'studio.updated', entityId: c.submissionId, data: { refineState: fallback.state, refineNote: note, refinedPrompt: fallback.state === 'done' ? final : null } }], emitCtx);
    open.events.emit(c.attemptEvents, emitCtx); // hand-off: the tracker enqueues on the committed `waiting`
  });
}

/** B-L7: the hand-off threw; nothing may stay `queued`/`waiting`. One tx fails the submission, its attempts and takes. */
function failHandOff(i: StudioSubmitInput, c: Created, cause: unknown): void {
  const message = cause instanceof Error ? cause.message : String(cause);
  const { open, emitCtx, now } = i;
  const error = kineError('internal', message, { at: now }).kine;
  try {
    open.tx((tx) => {
      tx.sqlite.prepare("UPDATE studio_submission SET refine_state = 'failed', refine_note = ? WHERE id = ?").run(message, c.submissionId);
      const events: Array<{ type: 'attempt.updated' | 'take.upserted'; entityId: string; data: Record<string, unknown> }> = [];
      for (const takeId of c.takeIds) {
        const a = tx.sqlite.prepare("SELECT id FROM attempt WHERE take_id = ? AND state IN ('waiting','queued')").all(takeId) as Array<{ id: string }>;
        for (const { id } of a) {
          tx.sqlite.prepare("UPDATE attempt SET state = 'failed', error_json = ?, finished_at = ? WHERE id = ?").run(JSON.stringify(error), now, id);
          events.push({ type: 'attempt.updated', entityId: id, data: { state: 'failed', pause_reason: null, error, finished_at: now } });
        }
        tx.sqlite.prepare("UPDATE take SET status = 'failed', finished_at = ? WHERE id = ?").run(now, takeId);
        events.push({ type: 'take.upserted', entityId: takeId, data: { status: 'failed', finished_at: now } });
      }
      open.events.emit([{ type: 'studio.updated', entityId: c.submissionId, data: { refineState: 'failed', refineNote: message } }], emitCtx);
      open.events.emit(events, emitCtx);
    });
  } catch {
    /* the failure record itself failed (project closed); `done` never rejects */
  }
}

/** Phase 1 commits before any work; the returned `done` covers refinement and the hand-off. */
export function submitStudio(i: StudioSubmitInput): StudioSubmission {
  const hold = i.payload.refine;
  const c = create(i, hold);
  const done = hold
    ? refineAndRelease(i, c).catch((e: unknown) => failHandOff(i, c, e))
    : Promise.resolve();
  return { submissionId: c.submissionId, cardId: c.cardId, takeIds: c.takeIds, done };
}

/** H13: a content-filter (or real-person) rejection and any non-transient error is never retried by the engine. */
export function autoRetryAllowed(error: { code: string; retryable: boolean }): boolean {
  return error.retryable && AUTO_RETRY_CODES.has(error.code);
}

export type StudioRetryStep = 'check_status' | 'new_attempt' | 'none';

/**
 * H14: what Retry does first on a card. `unknown` asks the provider for the status before any resubmit; `failed` starts a new
 * attempt (the user pressed Retry); other states have no Retry.
 */
export function retryStep(state: AttemptState): StudioRetryStep {
  if (state === 'unknown') return 'check_status';
  if (state === 'failed') return 'new_attempt';
  return 'none';
}
