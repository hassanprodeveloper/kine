// sound.import {soundId} (E5-T05a, A-E5-9): main downloads the Freesound preview (CC0 / CC-BY only) into the film's `tmp/`, then it is
// imported as a ready audio asset like a local file (A-E5-8). A download whose sha256 matches a ready imported audio asset returns that asset.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { SoundImportCommandPayloadSchema, SoundImportCommandResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { resolveInside } from '../../storage/paths';
import { defineCommand } from '../define';
import { importFileAsAsset } from '../media/import';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'sound.import',
  payload: SoundImportCommandPayloadSchema,
  result: SoundImportCommandResultSchema,
  stream: 'project',
  async handle(ctx, { soundId }) {
    const key = ctx.engine.get('credentials').get('freesound', 'api_key');
    if (key === null) throw kineError('auth_invalid', 'Add a Freesound API key', { at: ctx.now });
    const open = openUnlockedProject(ctx);
    const dest = resolveInside(open.root, `tmp/freesound.${randomBytes(6).toString('hex')}.part`);
    mkdirSync(resolveInside(open.root, 'tmp'), { recursive: true });
    try {
      const { credit } = await ctx.engine.get('hostRpc').call('freesound.download', { ciphertextB64: key.ciphertext.toString('base64'), soundId, destAbs: dest });
      const sha = createHash('sha256').update(readFileSync(dest)).digest('hex');
      const same = open.db.sqlite
        .prepare("SELECT id, duration_ms FROM asset WHERE kind = 'audio' AND role = 'import' AND state = 'ready' AND sha256 = ? ORDER BY created_at LIMIT 1")
        .get(sha) as { id: string; duration_ms: number | null } | undefined;
      if (same !== undefined) return { assetId: same.id, durationMs: same.duration_ms ?? 0, name: credit.name, credit };
      const res = await importFileAsAsset(ctx, open, dest, { kind: 'audio', mime: 'audio/mpeg', ext: 'mp3' });
      return { assetId: res.assetId, durationMs: res.durationMs!, name: credit.name, credit };
    } finally {
      rmSync(dest, { force: true });
    }
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
