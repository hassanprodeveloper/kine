// studio.history (spec 16 §8, H11/H12/H17): the library's takes, newest first, cursor-paged. `type` and `favorites` combine
// (favorites is a separate flag, H12); `total` is the filtered count for the header. Cursor = `<createdAt>:<takeId>`.
import { StudioHistoryPayloadSchema, StudioHistoryResultSchema } from '@kine/schema';
import type * as z from 'zod';
import { kineError } from '../errors';
import { defineQuery } from './define';

type StudioHistoryResult = z.output<typeof StudioHistoryResultSchema>;

interface Row {
  take_id: string;
  submission_id: string;
  modality: StudioHistoryResult['items'][number]['modality'];
  model_id: string;
  status: StudioHistoryResult['items'][number]['status'];
  favorite: number;
  output_asset_id: string | null;
  poster_asset_id: string | null;
  user_prompt: string;
  refined_prompt: string | null;
  created_at: number;
}

const PROMPT_HEAD = 140;

export const query = defineQuery({
  type: 'studio.history',
  payload: StudioHistoryPayloadSchema,
  result: StudioHistoryResultSchema,
  stream: 'project',
  handle(ctx, { type, favorites, cursor, limit }): StudioHistoryResult {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    const db = open.db.sqlite;

    const where = ['t.deleted_at IS NULL', 's.deleted_at IS NULL'];
    const args: unknown[] = [];
    if (type !== 'all') {
      where.push('s.modality = ?');
      args.push(type);
    }
    if (favorites) where.push('t.favorite = 1');
    const base = `FROM take t JOIN studio_submission s ON s.card_id = t.card_id WHERE ${where.join(' AND ')}`;
    const total = (db.prepare(`SELECT COUNT(*) AS n ${base}`).get(...args) as { n: number }).n;

    const page = [...where];
    const pageArgs = [...args];
    if (cursor !== undefined) {
      const m = /^(\d+):(.+)$/.exec(cursor);
      if (m === null) throw kineError('invalid_request', 'invalid cursor', { at: ctx.now });
      page.push('(t.created_at < ? OR (t.created_at = ? AND t.id < ?))');
      pageArgs.push(Number(m[1]), Number(m[1]), m[2]);
    }
    const rows = db
      .prepare(
        `SELECT t.id AS take_id, s.id AS submission_id, s.modality, s.model_id, t.status, t.favorite, t.output_asset_id,
          (SELECT p.id FROM asset p WHERE p.parent_asset_id = t.output_asset_id AND p.role = 'poster' AND p.state = 'ready' LIMIT 1) AS poster_asset_id,
          s.user_prompt, s.refined_prompt, t.created_at
         FROM take t JOIN studio_submission s ON s.card_id = t.card_id WHERE ${page.join(' AND ')}
         ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
      )
      .all(...pageArgs, limit + 1) as Row[];

    const more = rows.length > limit;
    const items = rows.slice(0, limit).map((r) => ({
      takeId: r.take_id,
      submissionId: r.submission_id,
      modality: r.modality,
      modelId: r.model_id,
      status: r.status,
      providerStatus: null,
      favorite: r.favorite === 1,
      posterAssetId: r.poster_asset_id,
      outputAssetId: r.output_asset_id,
      promptHead: (r.refined_prompt ?? r.user_prompt).slice(0, PROMPT_HEAD),
      createdAt: r.created_at,
    }));
    const last = items[items.length - 1];
    return { items, nextCursor: more && last !== undefined ? `${last.createdAt}:${last.takeId}` : null, total };
  },
});
