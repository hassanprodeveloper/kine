// take.detail (03 §4, 13 §6): everything the detail overlay shows for one take, from project.db only. Nothing here is a URL,
// an absolute path or a key: media is addressed by asset id, the file location is `<project name>/<relative path>` (display only).
import { KineErrorSchema, type KineError, TakeDetailPayloadSchema, TakeDetailResultSchema, type TakeDetailResult, parseEndStateJson } from '@kine/schema';
import { kineError } from '../errors';
import { redactSecrets } from '../providers/http';
import { readReviewRecord } from '../review/record';
import { defineQuery } from './define';

interface TakeRow {
  id: string;
  card_id: string;
  number: number;
  kind: TakeDetailResult['take']['kind'];
  model_id: string | null;
  provider: string | null;
  request_json: string;
  status: TakeDetailResult['take']['status'];
  output_asset_id: string | null;
  usage_json: string | null;
  approved_at: number | null;
  created_at: number;
  finished_at: number | null;
  end_state_json: string | null;
}
interface AttemptRow {
  id: string;
  number: number;
  trigger: TakeDetailResult['attempts'][number]['trigger'];
  state: TakeDetailResult['attempts'][number]['state'];
  error_json: string | null;
  created_at: number;
  submitted_at: number | null;
  finished_at: number | null;
  provider_job_id: string | null;
}
interface AssetRow {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'text';
  rel_path: string;
}

/**
 * Display scrub for engine-written text that can carry provider or OS detail (01 §1: no absolute path, URL or key reaches the
 * renderer). Bearer tokens go through the shared `redactSecrets`; URLs, absolute paths and long key-like tokens are replaced here.
 */
export function scrubText(text: string, roots: readonly string[] = []): string {
  // The project root is known exactly (it may contain spaces, which no generic path pattern can follow).
  let out = text;
  for (const r of roots) if (r.length > 1) out = out.split(r).join('<project>');
  return redactSecrets(out, [])
    .replace(/[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s"')]*/g, '<url>')
    .replace(/\\\\[^\s"')]+/g, '<path>')
    .replace(/[A-Za-z]:\\[^\s"')]*/g, '<path>')
    .replace(/(^|[\s"'(=,;])\/[^\s"')]*/g, '$1<path>')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}|\bAKIA[0-9A-Z]{16}\b|[A-Za-z0-9_-]{32,}/g, '<redacted>');
}

const primitive = (v: unknown): v is string | number | boolean => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const parse = (json: string | null): unknown => {
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
};

const scrubError = (e: KineError, roots: readonly string[]): KineError => ({
  ...e,
  message: scrubText(e.message, roots),
  ...(e.providerMessage === undefined ? {} : { providerMessage: scrubText(e.providerMessage, roots) }),
});

export const query = defineQuery({
  type: 'take.detail',
  payload: TakeDetailPayloadSchema,
  result: TakeDetailResultSchema,
  stream: 'project',
  handle(ctx, { takeId }): TakeDetailResult {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const db = open.db.sqlite;
    const roots = [open.root];
    const take = db.prepare('SELECT * FROM take WHERE id = ? AND deleted_at IS NULL').get(takeId) as TakeRow | undefined;
    if (take === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });

    const request = record(parse(take.request_json));
    const duration = request['durationSec'];
    const asset =
      take.output_asset_id === null
        ? undefined
        : (db.prepare("SELECT id, kind, rel_path FROM asset WHERE id = ? AND state = 'ready'").get(take.output_asset_id) as AssetRow | undefined);
    const hasProxy =
      asset !== undefined && db.prepare("SELECT 1 FROM asset WHERE parent_asset_id = ? AND role = 'proxy' AND state = 'ready' LIMIT 1").get(asset.id) !== undefined;

    // The file a ready take lives in; before that, where it will be written (kept in the request snapshot, Q-1-90).
    // Free-form request data never passes through: only the model manifest's own param keys, primitive values only.
    const manifest = take.model_id === null ? undefined : ctx.engine.get('catalog').get(take.model_id);
    const keys = new Set((manifest?.params ?? []).map((p) => p.key));
    const settings: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(record(request['settings']))) {
      if (keys.has(k) && primitive(v)) settings[k] = typeof v === 'string' ? scrubText(v, roots) : v;
    }
    // Provider-reported usage units: numbers only (DL-17).
    const usage: Record<string, number> = {};
    for (const [k, v] of Object.entries(record(parse(take.usage_json)))) if (typeof v === 'number' && Number.isFinite(v)) usage[k] = v;

    const rel = asset?.rel_path ?? (typeof request['relPath'] === 'string' ? request['relPath'] : null);
    const project = db.prepare('SELECT name FROM project LIMIT 1').get() as { name: string } | undefined;

    const attempts = (
      db
        .prepare('SELECT a.*, j.provider_job_id AS provider_job_id FROM attempt a LEFT JOIN job j ON j.attempt_id = a.id WHERE a.take_id = ? ORDER BY a.number')
        .all(takeId) as AttemptRow[]
    ).map((a) => {
      const raw = parse(a.error_json);
      const error = raw === null ? null : KineErrorSchema.safeParse(raw);
      return {
        id: a.id,
        number: a.number,
        trigger: a.trigger,
        state: a.state,
        error: error === null ? null : error.success ? scrubError(error.data, roots) : { code: 'internal' as const, message: 'The error details could not be read', retryable: false, at: a.finished_at ?? a.created_at },
        createdAt: a.created_at,
        submittedAt: a.submitted_at,
        finishedAt: a.finished_at,
        providerJobId: a.provider_job_id,
      };
    });

    // V14-T08, 04 §6: only a draft with a submitted provider task expires; the warning starts on day 12 after creation.
    const expiresAt =
      take.kind === 'draft'
        ? ((db.prepare('SELECT j.provider_expires_at AS at FROM job j JOIN attempt a ON a.id = j.attempt_id WHERE a.take_id = ? ORDER BY a.number DESC').get(takeId) as { at: number | null } | undefined)?.at ?? null)
        : null;
    const expiryWarning = expiresAt !== null && ctx.now >= take.created_at + 12 * 86_400_000;

    // DL-100: the lessons of the run that wrote the prompt (`request_json.revise.runId`), in the run's order; unknown ids are skipped.
    const lessonsUsed: TakeDetailResult['lessonsUsed'] = [];
    const revise = record(request['revise']);
    if (typeof revise['runId'] === 'string') {
      const given = parse((db.prepare('SELECT lessons_json FROM llm_run WHERE id = ?').get(revise['runId']) as { lessons_json: string | null } | undefined)?.lessons_json ?? null);
      for (const id of Array.isArray(given) ? given : []) {
        const l = typeof id === 'string' ? (db.prepare('SELECT id, text, scope_kind, scope_id, model_id, card_kind FROM lesson WHERE id = ?').get(id) as { id: string; text: string; scope_kind: string; scope_id: string | null; model_id: string | null; card_kind: string | null } | undefined) : undefined;
        if (l === undefined) continue;
        const key = l.scope_id ?? l.model_id ?? l.card_kind;
        lessonsUsed.push({ id: l.id, text: scrubText(l.text, roots), scope: l.scope_kind === 'film' || key === null ? l.scope_kind : `${l.scope_kind}:${key}` });
      }
    }

    return {
      take: {
        id: take.id,
        cardId: take.card_id,
        number: take.number,
        kind: take.kind,
        modelId: take.model_id,
        provider: take.provider,
        status: take.status,
        createdAt: take.created_at,
        finishedAt: take.finished_at,
        approvedAt: take.approved_at,
      },
      request: {
        prompt: typeof request['prompt'] === 'string' ? request['prompt'] : '',
        durationSec: typeof duration === 'number' ? duration : null,
        settings,
      },
      media: asset === undefined ? null : { assetId: asset.id, kind: asset.kind, hasProxy },
      usage: Object.keys(usage).length === 0 ? null : usage,
      file: rel === null ? null : { displayPath: `${project?.name ?? ''}/${rel}`.replace(/^\//, '') },
      attempts,
      expiresAt,
      expiryWarning,
      lessonsUsed,
      endState: parseEndStateJson(take.end_state_json ?? null),
      review: ((r) => (r.review === null && r.qc === null && r.fixRound === null ? null : r))(readReviewRecord(db, takeId)),
    };
  },
});
