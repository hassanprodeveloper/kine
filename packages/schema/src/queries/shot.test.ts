import { describe, expect, it } from 'vitest';
import { ShotPromptPreviewPayloadSchema, ShotPromptPreviewResultSchema } from './shot';

describe('shot.promptPreview schemas', () => {
  it('accepts a ULID payload and refuses extra keys', () => {
    expect(ShotPromptPreviewPayloadSchema.safeParse({ shotId: '01JABCDEFGHJKMNPQRSTVWXYZ0' }).success).toBe(true);
    expect(ShotPromptPreviewPayloadSchema.safeParse({ shotId: '01JABCDEFGHJKMNPQRSTVWXYZ0', x: 1 }).success).toBe(false);
  });
  it('accepts a result and refuses an unknown source', () => {
    const ok = { source: 'formatted', prompt: 'p', formatted: 'p', negative: null, truncatedFields: [], chars: 1, maxChars: 10, modelId: 'm', lint: [] };
    expect(ShotPromptPreviewResultSchema.safeParse(ok).success).toBe(true);
    expect(ShotPromptPreviewResultSchema.safeParse({ ...ok, source: 'x' }).success).toBe(false);
  });
});
