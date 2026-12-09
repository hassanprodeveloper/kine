// Warm-mode gate (FB-R4, spec 18 §4.7). Vendor-neutral.
import type { LlmCapabilities } from '@kine/schema';
import type { AnyStep } from '../steps/define';

/** Flipped only by FB2-T06 after FB0-T02 is recorded in `FB/DECISIONS.md` (FB-R4, 18 §4.7). */
export const WARM_MODE_ON = false;

/** Token cap of a warm session (18 §4.7 item 4): the number comes from FB0-T02, not from code. */
export const BRAIN_TOKEN_CAP: number | null = null;

/** How a run gets its context: the film session, a replay of the journal, or nothing (a fresh process). */
export function contextModeFor(step: AnyStep, caps: LlmCapabilities, o: { chunk: boolean; warm: boolean }): 'session' | 'replay' | 'fresh' {
  if (o.chunk || step.session === 'fresh' || step.scope !== 'film') return 'fresh';
  return caps.contextMode === 'session' && o.warm ? 'session' : 'replay';
}
