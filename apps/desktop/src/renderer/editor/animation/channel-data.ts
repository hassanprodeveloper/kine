// Channel shape guards. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/channel-data.ts, cut to flat channels (the schema has no composite channels).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { AnimationChannel, ElementAnimations } from './types';

export const hasKeys = (c: AnimationChannel | undefined): c is AnimationChannel => c !== undefined && c.keys.length > 0;

/** Every non-empty channel with its path. */
export function getChannelEntries(animations: ElementAnimations | undefined): Array<[string, AnimationChannel]> {
  return Object.entries(animations ?? {}).filter((e): e is [string, AnimationChannel] => hasKeys(e[1]));
}

/** `undefined` when no channel is left (the schema keeps `animations` absent rather than empty). */
export function toAnimations(animations: ElementAnimations): ElementAnimations | undefined {
  const kept = Object.fromEntries(getChannelEntries(animations));
  return Object.keys(kept).length > 0 ? kept : undefined;
}
