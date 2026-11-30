import { describe, expect, it } from 'vitest';
import { providerState } from './state';

describe('providerState (PV1, A-19)', () => {
  it.each([
    ['valid', { state: 'connected', reason: null }],
    ['quota', { state: 'paused', reason: 'quota_exhausted' }],
    ['invalid', { state: 'rejected', reason: 'auth_invalid' }],
    ['untested', { state: 'not_connected', reason: null }],
    [null, { state: 'not_connected', reason: null }],
  ] as const)('credential status %s', (status, expected) => {
    expect(providerState(status)).toEqual(expected);
  });
});
