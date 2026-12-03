import type { EntitySlice } from '../types';
import { mergePatch, removeEntity } from './_merge';

export const name = 'subjects';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'subject.upserted': (d, e) => mergePatch(d, name, e),
  'subject.removed': (d, e) => removeEntity(d, name, e),
};
