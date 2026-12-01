import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

// Studio submissions (spec 16 §8), keyed by submission id; a patch makes a new object only for that id.
export const name = 'studio';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'studio.updated': (d, e) => mergePatch(d, name, e),
};
