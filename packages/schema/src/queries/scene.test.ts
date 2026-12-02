import { describe, expect, it } from 'vitest';
import { SceneLookUsedSchema } from './scene';

describe('SceneLookUsedSchema (DL-89)', () => {
  it('carries previewAssetId as a string or null, and requires it', () => {
    const base = { lookId: 'l', name: 'Day', lockedAssetId: null };
    expect(SceneLookUsedSchema.parse({ ...base, previewAssetId: 'a' }).previewAssetId).toBe('a');
    expect(SceneLookUsedSchema.parse({ ...base, previewAssetId: null }).previewAssetId).toBeNull();
    expect(SceneLookUsedSchema.safeParse(base).success).toBe(false);
  });
});
