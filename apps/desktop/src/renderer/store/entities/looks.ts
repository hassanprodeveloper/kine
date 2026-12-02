import type { EntitySlice } from '../types';
import { mergePatch, removeEntity } from './_merge';

export const name = 'looks';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'look.upserted': (d, e) => mergePatch(d, name, e),
  'look.removed': (d, e) => removeEntity(d, name, e),
};
