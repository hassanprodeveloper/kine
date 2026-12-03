// Adaptive poll interval and the latency model behind it (07 §3, Q-1-18).
import type { ModelManifest } from '@kine/schema';

export const QUEUED_INTERVAL_MS = 20_000;
export const EWMA_ALPHA = 0.3;
export const JITTER = 0.1;

export type DurationBucket = 'le5' | 'le10' | 'le15' | 'gt15';

export function durationBucket(sec: number): DurationBucket {
  if (sec <= 5) return 'le5';
  if (sec <= 10) return 'le10';
  if (sec <= 15) return 'le15';
  return 'gt15';
}

/** Key inside `settings['tracker.latencyEwma']` (Q-1-18). */
export const latencyKey = (modelId: string, resolution: string, bucket: DurationBucket): string => `${modelId}|${resolution}|${bucket}`;

/** Manifest seed: `(baseSec + perOutputSec x duration) x resolution factor` (06 §4); a missing factor counts as 1. */
export function seedLatencySec(manifest: ModelManifest, resolution: string, durationSec: number): number {
  const { baseSec, perOutputSec, byResolution } = manifest.latency;
  return (baseSec + perOutputSec * durationSec) * (byResolution[resolution] ?? 1);
}

/** Local EWMA once observed, otherwise the manifest seed. */
export function expectedSec(manifest: ModelManifest, ewma: Readonly<Record<string, number>>, resolution: string, durationSec: number): number {
  return ewma[latencyKey(manifest.id, resolution, durationBucket(durationSec))] ?? seedLatencySec(manifest, resolution, durationSec);
}

export const updateEwma = (prev: number, observed: number): number => EWMA_ALPHA * observed + (1 - EWMA_ALPHA) * prev;

/** Interval until the next status call by phase (07 §3 table), before jitter. */
export function nextPollDelayMs(o: { elapsedMs: number; expectedMs: number; queued: boolean }): number {
  if (o.queued) return QUEUED_INTERVAL_MS;
  const pct = o.expectedMs > 0 ? o.elapsedMs / o.expectedMs : Number.POSITIVE_INFINITY;
  if (pct > 1.5) return 15_000;
  if (pct > 0.9) return 4_000;
  if (pct >= 0.5) return 10_000;
  return 30_000;
}

/** +-10 % on every interval. */
export const jitter = (ms: number, random: () => number): number => Math.round(ms * (1 - JITTER + 2 * JITTER * random()));
