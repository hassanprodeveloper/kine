import type { EntitySlice } from '../types';
import { mergePatch, removeEntity } from './_merge';

// DL-106: sequences (heading rows of the Scenes list). Seeded from the snapshot's `sequences` section, kept by these events.
export const name = 'sequences';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'sequence.upserted': (d, e) => mergePatch(d, name, e),
  'sequence.removed': (d, e) => removeEntity(d, name, e),
};
