import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'cards';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'card.upserted': (d, e) => mergePatch(d, name, e),
};
