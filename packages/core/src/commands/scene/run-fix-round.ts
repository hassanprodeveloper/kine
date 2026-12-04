// scene.runFixRound (V9-T06): one confirmed quote, one `take.revise` per batch item (normal tracker, credits, retries), every new take
// marked `fixRound {roundId, recheck: 'pending'}`. Refuses before creating anything when the batch or quote moved since the user saw it.
import { ulid } from 'ulid';
import { QuoteSchema, SceneRunFixRoundPayloadSchema, SceneRunFixRoundResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { batchQuote, fixRoundBatch } from '../../review/fix-round';
import { writeReviewRecord } from '../../review/record';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { reviseTake } from '../take/revise';

export const command = defineCommand({
  type: 'scene.runFixRound',
  payload: SceneRunFixRoundPayloadSchema,
  result: SceneRunFixRoundResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId, takeIds, expectedQuote }) {
    const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    if (sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw bad(`unknown scene ${sceneId}`);
    const batch = fixRoundBatch(sqlite, sceneId);
    if (batch.openRound !== null) throw bad(`round_open: round ${batch.openRound.roundId} still waits for its re-check`);
    if (batch.items.length === 0) throw bad('empty_batch: this scene has no prompt-level fix to run');
    const quote = batchQuote(sqlite, batch.items);
    const same = [...takeIds].sort().join() === batch.items.map((i) => i.takeId).sort().join();
    if (!same || JSON.stringify(QuoteSchema.parse(quote)) !== JSON.stringify(QuoteSchema.parse(expectedQuote))) {
      throw bad('quote_changed: the fixes or their cost changed; look at the new quote');
    }

    const roundId = ulid();
    const newTakeIds: string[] = [];
    for (const item of batch.items) {
      const { takeId } = await reviseTake(ctx, { fromTakeId: item.takeId, issueIds: item.issueIds, withLessons: true });
      open.tx((tx) => {
        writeReviewRecord(tx.sqlite, takeId, { fixRound: { roundId, recheck: 'pending' } });
        open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: {} }], {
          ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
          clientId: ctx.client.id,
        });
      });
      newTakeIds.push(takeId);
    }
    return { roundId, newTakeIds };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'quote' } as const;
