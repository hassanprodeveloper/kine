import type { EntitySlice } from '../types';

// `scene_subject` rows (DL-70, S8-T03): seeded from the snapshot (keyed `<scene_id>:<subject_id>`); no event carries them.
export const name = 'sceneSubjects';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {};
