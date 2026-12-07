import type { EntitySlice } from '../types';
import { mergePatch } from './_merge';

// FB2-T05: the film's brain session by project id (`state`, `rebuildReason`, `estTokens`, `turns`); the Film settings node refetches `brain.state` when it changes.
export const name = 'brain';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'brain.updated': (d, e) => mergePatch(d, name, { ...e, entityId: (e.data as { projectId?: string } | undefined)?.projectId ?? e.entityId }),
};
