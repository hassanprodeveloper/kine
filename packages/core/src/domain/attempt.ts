// Attempt (card) state machine, pure (04 §3, DL-13). The tracker applies these; nothing else decides transitions.
import type * as z from 'zod';
import type { AttemptUpdatedSchema } from '@kine/schema';

export type AttemptState = NonNullable<z.infer<typeof AttemptUpdatedSchema>['state']>;
export type PauseReason = NonNullable<z.infer<typeof AttemptUpdatedSchema>['pause_reason']>;

export type AttemptEvent =
  /** limiter slot + preflight ok */
  | { type: 'slot' }
  /** offline / provider paused / disk full */
  | { type: 'pause'; reason: PauseReason }
  /** stays waiting with a reason (`blocked_chain` §8, `limiter`) */
  | { type: 'wait'; reason: PauseReason }
  /** cause cleared */
  | { type: 'resume' }
  /** provider accepted, job id saved */
  | { type: 'accepted' }
  /** sync provider returned the result inline */
  | { type: 'sync_ready' }
  /** sync provider returned a URL to download */
  | { type: 'sync_url' }
  /** response lost after send (DL-29) */
  | { type: 'response_lost' }
  /** rejected / provider failed / expired / user abandons */
  | { type: 'fail' }
  /** transient before send / rate limit (backoff) */
  | { type: 'transient' }
  /** reconcile found the provider task */
  | { type: 'reconciled' }
  /** user confirms resubmit of an unknown submit */
  | { type: 'confirm_resubmit' }
  /** provider succeeded (async) */
  | { type: 'succeeded' }
  /** card deleted, provider supports cancel */
  | { type: 'cancel' }
  /** file verified + moved */
  | { type: 'downloaded' }
  /** URL expired / download limit reached */
  | { type: 'expired' }
  | { type: 'retry_download' };

export type AttemptEventType = AttemptEvent['type'];

export const ATTEMPT_EVENTS = [
  'slot', 'pause', 'wait', 'resume', 'accepted', 'sync_ready', 'sync_url', 'response_lost', 'fail',
  'transient', 'reconciled', 'confirm_resubmit', 'succeeded', 'cancel', 'downloaded', 'expired', 'retry_download',
] as const satisfies readonly AttemptEventType[];

export interface AttemptTransition {
  state: AttemptState;
  pauseReason: PauseReason | null;
}

const TERMINAL: ReadonlySet<AttemptState> = new Set(['ready', 'failed', 'cancelled', 'lost']);
export const isTerminal = (s: AttemptState): boolean => TERMINAL.has(s);

const to = (state: AttemptState, pauseReason: PauseReason | null = null): AttemptTransition => ({ state, pauseReason });

/** Next state, or `null` when the event is not allowed from `state` (the diagram has no such edge). */
export function transitionAttempt(state: AttemptState, event: AttemptEvent): AttemptTransition | null {
  switch (state) {
    case 'waiting':
      if (event.type === 'slot') return to('submitting');
      if (event.type === 'pause') return to('paused', event.reason);
      if (event.type === 'wait') return to('waiting', event.reason);
      return null;
    case 'paused':
      return event.type === 'resume' ? to('waiting') : null;
    case 'submitting':
      switch (event.type) {
        case 'accepted': return to('generating');
        case 'sync_ready': return to('ready');
        case 'sync_url': return to('downloading');
        case 'response_lost': return to('unknown');
        case 'fail': return to('failed');
        case 'transient': return to('waiting');
        default: return null;
      }
    case 'unknown':
      switch (event.type) {
        case 'reconciled': return to('generating');
        case 'confirm_resubmit': return to('waiting');
        case 'fail': return to('failed');
        default: return null;
      }
    case 'generating':
      switch (event.type) {
        case 'succeeded': return to('downloading');
        case 'fail': return to('failed');
        case 'cancel': return to('cancelled');
        default: return null;
      }
    case 'downloading':
      switch (event.type) {
        case 'downloaded': return to('ready');
        case 'expired': return to('lost');
        case 'retry_download': return to('downloading');
        default: return null;
      }
    case 'ready':
    case 'failed':
    case 'cancelled':
    case 'lost':
      return null;
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}
