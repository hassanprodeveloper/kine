import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'lessons';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'lesson.upserted': (d, e) => mergePatch(d, name, e),
};
