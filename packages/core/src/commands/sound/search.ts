// sound.search {query, page} (E5-T05a, A-E5-9): Freesound search through main with the user's key. The engine hands main only the
// stored ciphertext; main decrypts, calls Freesound and drops every result that is not CC0 or CC-BY.
import { SoundSearchCommandPayloadSchema, SoundSearchCommandResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'sound.search',
  payload: SoundSearchCommandPayloadSchema,
  result: SoundSearchCommandResultSchema,
  stream: 'app',
  async handle(ctx, { query, page }) {
    const key = ctx.engine.get('credentials').get('freesound', 'api_key');
    if (key === null) throw kineError('auth_invalid', 'Add a Freesound API key', { at: ctx.now });
    return ctx.engine.get('hostRpc').call('freesound.search', { ciphertextB64: key.ciphertext.toString('base64'), query, page });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
