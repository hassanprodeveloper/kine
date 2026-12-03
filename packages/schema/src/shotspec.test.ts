import { describe, expect, it } from 'vitest';
import { ShotSpecSchema } from './shotspec';

const spec = {
  subjectAction: 'Ana lights a lantern.', shotSize: 'MS', cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null,
  environment: null, dialogue: [], sound: null, durationSec: 4, references: [], continuityNotes: null, negative: null,
};
describe('ShotSpecSchema (05 §5)', () => {
  it('accepts a full spec and is closed', () => {
    expect(ShotSpecSchema.safeParse(spec).success).toBe(true);
    expect(ShotSpecSchema.safeParse({ ...spec, extra: 1 }).success).toBe(false);
  });
  it('rejects an unknown shot size and a ref role', () => {
    expect(ShotSpecSchema.safeParse({ ...spec, shotSize: 'XL' }).success).toBe(false);
    expect(ShotSpecSchema.safeParse({ ...spec, references: [{ role: 'x', subjectId: null, lookId: null, assetId: null, purpose: null }] }).success).toBe(false);
  });
});
