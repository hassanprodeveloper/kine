// Chained shots wait (W23, C11): a shot with `chain_prev` waits while the previous shot of its scene is not approved.
// Waiting is a card display state, not an attempt state: no attempt exists while it lasts (04 chain wait).
export interface ChainShot {
  id: string;
  scene_id: string;
  order_key: string;
  folder_name: string;
  chain_prev: boolean;
  status: string;
}

/** The folder name ("SH02") of the previous shot the given shot waits for, or `null` when it does not wait. */
export function waitingOn(shot: ChainShot, all: readonly ChainShot[]): string | null {
  if (!shot.chain_prev) return null;
  let prev: ChainShot | undefined;
  for (const o of all) {
    if (o.scene_id !== shot.scene_id || o.order_key >= shot.order_key) continue;
    if (prev === undefined || o.order_key > prev.order_key) prev = o;
  }
  if (prev === undefined || prev.status === 'approved') return null;
  return prev.folder_name;
}
