import type { EntitySlice } from '../types';
import { mergePatch, removeEntity } from './_merge';

export const name = 'nodes';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'node.upserted': (d, e) => mergePatch(d, name, e),
  'node.removed': (d, e) => removeEntity(d, name, e),
};
