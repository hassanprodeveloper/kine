import type { EntitySlice } from '../types';

/** V14-T05: idea rows keyed by their Idea NODE id (the node renders `data.id`); `idea.upserted` carries `node_id` on every event. */
export const name = 'ideas';
export const initial: EntitySlice['initial'] = {};
export const handlers: EntitySlice['handlers'] = {
  'idea.upserted': (d, e) => {
    const data = e.data as { node_id?: string } | undefined;
    const map = d[name];
    if (!map || data?.node_id === undefined) return;
    map[data.node_id] = { ...(map[data.node_id] as object | undefined), ...data, id: e.entityId };
  },
};
