import { describe, expect, it } from 'vitest';
import { DirectorProfilesResultSchema, VIDEO_TYPES } from '@kine/schema';
import { query } from './director-profiles';

describe('director.profiles query', () => {
  it('is an app-stream query returning the seven profiles in the contract shape', async () => {
    expect(query.stream).toBe('app');
    const res = await query.handle({} as never, {});
    expect(DirectorProfilesResultSchema.safeParse(res).success).toBe(true);
    expect(res.profiles.map((p) => p.id).sort()).toEqual([...VIDEO_TYPES].sort());
    expect(res.profiles.find((p) => p.id === 'short_video')).toMatchObject({ defaultLengthSec: 60, defaultAspectRatio: '9:16' });
  });
});
