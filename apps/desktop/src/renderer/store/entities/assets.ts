import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'assets';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'asset.updated': (d, e) => mergePatch(d, name, e),
};
