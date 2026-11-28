import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'takes';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'take.upserted': (d, e) => mergePatch(d, name, e),
};
