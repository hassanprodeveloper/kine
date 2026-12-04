// scene.recheckFixRound (V9-T06): QC then one review per new take of the round, once. Never starts another round.
import { SceneRecheckFixRoundPayloadSchema, SceneRecheckFixRoundResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { readReviewRecord, writeReviewRecord } from '../../review/record';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { command as review } from '../take/review';
import { command as runQc } from '../take/run-qc';

const SKIPPED = ['failed', 'cancelled', 'lost'];

export const command = defineCommand({
  type: 'scene.recheckFixRound',
  payload: SceneRecheckFixRoundPayloadSchema,
  result: SceneRecheckFixRoundResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId, roundId }) {
    const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    const rows = (
      sqlite
        .prepare(
          `SELECT t.id, t.status FROM take t JOIN card c ON c.id = t.card_id JOIN shot sh ON sh.id = c.shot_id
           WHERE sh.scene_id = ? AND t.deleted_at IS NULL AND t.review_json IS NOT NULL ORDER BY t.number, t.id`,
        )
        .all(sceneId) as { id: string; status: string }[]
    ).filter((r) => readReviewRecord(sqlite, r.id).fixRound?.roundId === roundId);
    if (rows.length === 0) throw bad(`unknown round ${roundId} in scene ${sceneId}`);
    const pending = rows.filter((r) => readReviewRecord(sqlite, r.id).fixRound?.recheck === 'pending');
    if (pending.length === 0) throw bad(`already_rechecked: round ${roundId} was re-checked`);
    if (pending.some((r) => r.status !== 'ready' && !SKIPPED.includes(r.status))) throw bad('not_ready: the new takes are still being made');

    const reviewed: string[] = [];
    for (const t of pending) {
      if (t.status === 'ready') {
        await runQc.handle(ctx, { takeId: t.id });
        await review.handle(ctx, { takeId: t.id });
        reviewed.push(t.id);
      }
      open.tx((tx) => {
        writeReviewRecord(tx.sqlite, t.id, { fixRound: { roundId, recheck: 'done' } });
        open.events.emit([{ type: 'take.upserted' as const, entityId: t.id, data: {} }], {
          ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
          clientId: ctx.client.id,
        });
      });
    }
    return { reviewed };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
