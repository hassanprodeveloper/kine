import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'project';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'project.updated': (d, e) => mergePatch(d, name, e),
};
