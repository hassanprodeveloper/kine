import type { ErrorCode, KineError } from '@kine/schema';

/** Throwable carrying a KineError (03 §8). */
export class KineErrorException extends Error {
  readonly kine: KineError;
  constructor(kine: KineError) {
    super(kine.message);
    this.name = 'KineErrorException';
    this.kine = kine;
  }
}

/** Engine callers pass `at: ctx.now()` so errors use the injected clock; `Date.now()` is the fallback. */
export function kineError(
  code: ErrorCode,
  message: string,
  extra: Partial<Omit<KineError, 'code' | 'message'>> = {},
): KineErrorException {
  return new KineErrorException({ retryable: false, at: Date.now(), ...extra, code, message });
}
