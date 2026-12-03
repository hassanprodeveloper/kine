import type { EntitySlice } from '../types';

// Q-1-51: one file per entity slice, discovered by glob. `_`-prefixed files are helpers.
const modules = import.meta.glob<EntitySlice>(['./*.ts', '!./_*.ts', '!./*.test.ts'], { eager: true });

export const entitySlices: EntitySlice[] = Object.values(modules);

/** event type -> slices that handle it. */
export const handlersByType: Map<string, EntitySlice[]> = new Map();
for (const slice of entitySlices) {
  for (const type of Object.keys(slice.handlers)) {
    const list = handlersByType.get(type) ?? [];
    list.push(slice);
    handlersByType.set(type, list);
  }
}
