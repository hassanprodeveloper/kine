import type { EntitySlice } from '../types';
import { mergePatch, removeEntity } from './_merge';

export const name = 'scenes';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'scene.upserted': (d, e) => mergePatch(d, name, e),
  'scene.reordered': (d, e) => mergePatch(d, name, e),
  'scene.removed': (d, e) => removeEntity(d, name, e),
};
