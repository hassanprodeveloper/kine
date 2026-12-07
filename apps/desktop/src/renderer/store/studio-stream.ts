// Studio stream to the renderer (H9): the hub coalesces events to one frame per ~250 ms, `applyFrame` commits it once.
// Home reads the live `take.upserted` patches (keyed by take id) and overlays them on the history cards (`mergeTakePatches`).
import type { KineState } from './types';

/** The library stream's take patches, keyed by take id; the reference changes only when a take event lands. */
export const selectStudioTakes = (s: KineState): Record<string, unknown> => s.entities['takes'] ?? EMPTY;
const EMPTY: Record<string, unknown> = {};
