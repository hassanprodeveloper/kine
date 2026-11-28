import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'shots';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'shot.upserted': (d, e) => mergePatch(d, name, e),
};
