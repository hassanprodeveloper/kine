import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'attempts';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'attempt.updated': (d, e) => mergePatch(d, name, e),
};
