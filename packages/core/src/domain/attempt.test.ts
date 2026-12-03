import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ATTEMPT_STATES } from '@kine/schema';
import { ATTEMPT_EVENTS, isTerminal, transitionAttempt, type AttemptEvent, type AttemptState } from './attempt';

const ev = (type: AttemptEvent['type']): AttemptEvent =>
  type === 'pause' ? { type, reason: 'offline' } : type === 'wait' ? { type, reason: 'limiter' } : ({ type } as AttemptEvent);

// 04 §3 diagram, every edge: [from, event, to].
const EDGES: [AttemptState, AttemptEvent['type'], AttemptState][] = [
  ['waiting', 'slot', 'submitting'],
  ['waiting', 'pause', 'paused'],
  ['waiting', 'wait', 'waiting'],
  ['paused', 'resume', 'waiting'],
  ['submitting', 'accepted', 'generating'],
  ['submitting', 'sync_ready', 'ready'],
  ['submitting', 'sync_url', 'downloading'],
  ['submitting', 'response_lost', 'unknown'],
  ['submitting', 'fail', 'failed'],
  ['submitting', 'transient', 'waiting'],
  ['unknown', 'reconciled', 'generating'],
  ['unknown', 'confirm_resubmit', 'waiting'],
  ['unknown', 'fail', 'failed'],
  ['generating', 'succeeded', 'downloading'],
  ['generating', 'fail', 'failed'],
  ['generating', 'cancel', 'cancelled'],
  ['downloading', 'downloaded', 'ready'],
  ['downloading', 'expired', 'lost'],
  ['downloading', 'retry_download', 'downloading'],
];

describe('transitionAttempt table', () => {
  it('covers every state x event: documented edges succeed, all others are rejected', () => {
    for (const from of ATTEMPT_STATES)
      for (const type of ATTEMPT_EVENTS) {
        const edge = EDGES.find(([f, e]) => f === from && e === type);
        const got = transitionAttempt(from, ev(type));
        if (edge) expect(got?.state, `${from} --${type}-->`).toBe(edge[2]);
        else expect(got, `${from} --${type}-->`).toBeNull();
      }
  });

  it('terminal states have no exits', () => {
    for (const s of ['ready', 'failed', 'cancelled', 'lost'] as const) {
      expect(isTerminal(s)).toBe(true);
      for (const t of ATTEMPT_EVENTS) expect(transitionAttempt(s, ev(t))).toBeNull();
    }
    expect(isTerminal('unknown')).toBe(false);
  });

  it('sets pause_reason on pause/wait and clears it elsewhere', () => {
    expect(transitionAttempt('waiting', { type: 'pause', reason: 'disk_full' })).toEqual({ state: 'paused', pauseReason: 'disk_full' });
    expect(transitionAttempt('waiting', { type: 'wait', reason: 'blocked_chain' })).toEqual({ state: 'waiting', pauseReason: 'blocked_chain' });
    expect(transitionAttempt('paused', { type: 'resume' })).toEqual({ state: 'waiting', pauseReason: null });
    expect(transitionAttempt('waiting', { type: 'slot' })).toEqual({ state: 'submitting', pauseReason: null });
  });
});

describe('transitionAttempt properties', () => {
  const eventArb = fc.constantFrom(...ATTEMPT_EVENTS).map(ev);

  it('never reaches ready without submitting, and never without generating unless the provider is sync', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (events) => {
        let s: AttemptState = 'waiting';
        const visited = new Set<AttemptState>([s]);
        let sync = false;
        for (const e of events) {
          const next = transitionAttempt(s, e);
          if (!next) continue;
          if (e.type === 'sync_ready' || e.type === 'sync_url') sync = true;
          s = next.state;
          visited.add(s);
        }
        if (s === 'ready') {
          expect(visited.has('submitting')).toBe(true);
          expect(sync || visited.has('generating')).toBe(true);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('terminal states are absorbing and every result is a valid state', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (events) => {
        let s: AttemptState = 'waiting';
        for (const e of events) {
          const next = transitionAttempt(s, e);
          if (isTerminal(s)) expect(next).toBeNull();
          if (next) {
            expect(ATTEMPT_STATES).toContain(next.state);
            s = next.state;
          }
        }
      }),
    );
  });
});
