import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

export const name = 'llmRuns';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'llm.run.updated': (d, e) => mergePatch(d, name, e),
};
