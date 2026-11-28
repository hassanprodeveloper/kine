import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'identities';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'identity.updated': (d, e) => mergePatch(d, name, e),
};
