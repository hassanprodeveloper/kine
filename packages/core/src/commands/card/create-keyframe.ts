// card.createKeyframe (V14-T01, U2): the shot's optional start or end keyframe card, created before any work (node-first).
// It lives on the shot video card's node; a repeat answers `created: false`. `end` needs a video model with last-frame support.
import { CardCreateKeyframePayloadSchema, CardCreateKeyframeResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { kineError } from '../../errors';
import { resolveVideoModelFor } from '../../domain/video-model';
import type { HandlerCtx } from '../define';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const KEYFRAME_KIND = { start: 'keyframe_start', end: 'keyframe_end' } as const;

/** Refuses `invalid_request` when the shot's video model cannot take that frame (spec 04 §8 Model check `frames.first`/`frames.last`). */
export function assertFrameSupport(ctx: HandlerCtx, sqlite: Parameters<typeof resolveVideoModelFor>[1], modelId: string | null, which: 'start' | 'end'): void {
  const frames = resolveVideoModelFor(ctx.engine, sqlite, modelId).capabilities.frames;
  if (which === 'start' ? !frames.first : !frames.last) throw kineError('invalid_request', `The shot's video model has no ${which === 'start' ? 'first' : 'last'}-frame support.`, { at: ctx.now });
}

export const command = defineCommand({
  type: 'card.createKeyframe',
  payload: CardCreateKeyframePayloadSchema,
  result: CardCreateKeyframeResultSchema,
  stream: 'project',
  handle(ctx, { shotId, which }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const video = tx.sqlite.prepare("SELECT c.node_id, s.model_id FROM card c JOIN shot s ON s.id = c.shot_id WHERE c.shot_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL").get(shotId) as
        | { node_id: string; model_id: string | null }
        | undefined;
      if (video === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      const kind = KEYFRAME_KIND[which];
      const existing = tx.sqlite.prepare('SELECT id FROM card WHERE shot_id = ? AND kind = ? AND deleted_at IS NULL').get(shotId, kind) as { id: string } | undefined;
      if (existing !== undefined) return { cardId: existing.id, created: false };
      assertFrameSupport(ctx, tx.sqlite, video.model_id, which);
      const cardId = ulid(ctx.now);
      tx.sqlite.prepare('INSERT INTO card (id, node_id, kind, shot_id) VALUES (?, ?, ?, ?)').run(cardId, video.node_id, kind, shotId);
      open.events.emit(
        [{ type: 'card.upserted', entityId: cardId, data: { node_id: video.node_id, kind, look_id: null, shot_id: shotId, selected_take_id: null, current_take_id: null, take_count: 0 } }],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      return { cardId, created: true };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
