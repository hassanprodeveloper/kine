// Export frame and audio-window times (E4-T03c). Pure; integer ticks (A-E1-2).
import { TICKS_PER_SECOND, ticksPerFrame, type EditorFps } from '@kine/schema';

/** Timeline ticks of the start of frame `i`. */
export const frameTicks = (i: number, fps: EditorFps): number => i * ticksPerFrame(fps);

/** `[fromTicks, toTicks)` windows of `windowSec` that cover `[0, durationTicks)` exactly; the last one is short. */
export function audioWindows(durationTicks: number, windowSec = 1): Array<[number, number]> {
  const step = windowSec * TICKS_PER_SECOND;
  const out: Array<[number, number]> = [];
  for (let from = 0; from < durationTicks; from += step) out.push([from, Math.min(from + step, durationTicks)]);
  return out;
}
