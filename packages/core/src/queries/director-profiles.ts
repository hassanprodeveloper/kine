// director.profiles (V3-T08, DL-111): every video-type profile, for the creation form. App stream: works with no film open.
import { DirectorProfilesPayloadSchema, DirectorProfilesResultSchema } from '@kine/schema';
import { loadProfiles } from '../director/profiles';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'director.profiles',
  payload: DirectorProfilesPayloadSchema,
  result: DirectorProfilesResultSchema,
  stream: 'app',
  handle: () => ({
    profiles: [...loadProfiles().values()].map((p) => ({ id: p.id, label: p.label, inputs: p.inputs, defaultLengthSec: p.defaultLengthSec, defaultAspectRatio: p.defaultAspectRatio })),
  }),
});
