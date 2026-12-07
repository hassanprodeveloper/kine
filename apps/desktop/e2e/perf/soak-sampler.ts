// Soak sampler (PLAN 9.12; 14 §8, 07 §12): pure growth detector over memory/engine samples, plus a periodic sampler.
import { BUDGETS } from './budgets';

export interface SoakSample {
  tMs: number;
  rendererRssBytes: number;
  engineRssBytes: number;
  engineTimers?: number;
  engineListeners?: number;
}

export interface SoakVerdict {
  ok: boolean;
  failures: string[];
}

/** Minimum samples before a series can be called monotonic. */
const MIN_MONOTONIC_SAMPLES = 4;

/** True when the series never decreases and ends above where it started (a leak shape, not noise). */
export function isMonotonicGrowth(values: readonly number[]): boolean {
  if (values.length < MIN_MONOTONIC_SAMPLES) return false;
  for (let i = 1; i < values.length; i++) if (values[i]! < values[i - 1]!) return false;
  return values.at(-1)! > values[0]!;
}

export function evaluateSoak(samples: readonly SoakSample[]): SoakVerdict {
  const failures: string[] = [];
  if (samples.length === 0) return { ok: false, failures: ['no samples'] };
  const peakRenderer = Math.max(...samples.map((s) => s.rendererRssBytes));
  if (peakRenderer >= BUDGETS.rendererSoakBytes) failures.push(`renderer memory ${peakRenderer} B >= ${BUDGETS.rendererSoakBytes} B`);
  const engineGrowth = samples.at(-1)!.engineRssBytes - samples[0]!.engineRssBytes;
  if (engineGrowth >= BUDGETS.engineRssGrowthBytes) failures.push(`engine RSS growth ${engineGrowth} B >= ${BUDGETS.engineRssGrowthBytes} B`);
  for (const key of ['engineTimers', 'engineListeners'] as const) {
    const series = samples.map((s) => s[key]).filter((v): v is number => v !== undefined);
    if (isMonotonicGrowth(series)) failures.push(`${key} grew monotonically (${series[0]} -> ${series.at(-1)})`);
  }
  return { ok: failures.length === 0, failures };
}

/** Calls `take` every `intervalMs` until `durationMs` has passed (one sample at the start, one at the end). */
export async function runSampler(
  take: (tMs: number) => Promise<SoakSample>,
  durationMs: number,
  intervalMs: number,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<SoakSample[]> {
  const samples: SoakSample[] = [];
  for (let t = 0; ; t += intervalMs) {
    const at = Math.min(t, durationMs);
    samples.push(await take(at));
    if (at >= durationMs) return samples;
    await sleep(Math.min(intervalMs, durationMs - at));
  }
}
