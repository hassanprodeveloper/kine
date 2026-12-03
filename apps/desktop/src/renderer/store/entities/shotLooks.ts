import type { EntitySlice } from '../types';

// `shot_look` rows (S4-T07): seeded from the snapshot (rows keyed `<shot_id>:<subject_id>`); no event carries them.
export const name = 'shotLooks';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {};
