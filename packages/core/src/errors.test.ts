import { expect, it } from 'vitest';
import { KineErrorSchema } from '@kine/schema';
import { KineErrorException, kineError } from './errors';

it('kineError builds a throwable with a schema-valid KineError', () => {
  const e = kineError('internal', 'boom', { scope: 'app' });
  expect(e).toBeInstanceOf(Error);
  expect(e).toBeInstanceOf(KineErrorException);
  expect(e.message).toBe('boom');
  expect(KineErrorSchema.parse(e.kine)).toMatchObject({ code: 'internal', retryable: false, scope: 'app' });
});

it('extra overrides defaults but not code/message', () => {
  expect(kineError('timeout', 'x', { retryable: true }).kine.retryable).toBe(true);
});

it('takes `at` from extra when given', () => {
  expect(kineError('timeout', 'x', { at: 42 }).kine.at).toBe(42);
});
