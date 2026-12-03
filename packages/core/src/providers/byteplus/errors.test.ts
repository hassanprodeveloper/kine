import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { metaOf } from '../http';
import { mapBytePlusError } from './errors';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/byteplus/client/errors');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

interface Fx {
  source: string;
  response: { status: number; body: unknown };
  expect: { code: string; providerCode?: string; message: string };
}

describe('mapBytePlusError fixtures', () => {
  it('has fixtures tagged with a Q-1-52 source', () => {
    expect(files.length).toBeGreaterThan(25);
    for (const f of files) {
      const fx = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fx;
      expect(['production-observed 2026-11-28', 'docs, UNVERIFIED']).toContain(fx.source);
    }
  });

  for (const f of files) {
    it(`maps ${f}`, () => {
      const fx = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fx;
      const e = mapBytePlusError(fx.response.status, fx.response.body, 'after_send', 1234);
      expect(e.code).toBe(fx.expect.code);
      expect(e.provider).toBe('byteplus');
      expect(e.providerCode).toBe(fx.expect.providerCode);
      expect(e.message).toBe(fx.expect.message); // "Request id: …" stripped
      expect(e.at).toBe(1234);
      expect(metaOf(e)).toEqual({ phase: 'after_send', status: fx.response.status });
    });
  }

  it('carries the phase tag', () => {
    expect(metaOf(mapBytePlusError(500, undefined, 'before_send'))?.phase).toBe('before_send');
  });

  it('falls back to provider_error for an empty or non-JSON body', () => {
    expect(mapBytePlusError(502, undefined, 'after_send').code).toBe('provider_error');
    expect(mapBytePlusError(502, 'oops', 'after_send').message).toContain('HTTP 502');
  });

  it('sets retryable and scope per 05 §2', () => {
    const q = mapBytePlusError(403, { error: { code: 'AccountOverdueError', message: 'x' } }, 'after_send');
    expect(q).toMatchObject({ retryable: false, scope: 'provider' });
    const r = mapBytePlusError(429, { error: { message: 'x' } }, 'after_send');
    expect(r.retryable).toBe(true);
  });

  it('redacts supplied secrets and bearer tokens from code and messages', () => {
    const key = 'placeholder-key-xyz';
    const e = mapBytePlusError(
      400,
      { error: { code: 'InvalidParameter', message: `bad ${key} and Bearer tok.en` } },
      'after_send',
      1,
      [key],
    );
    expect(JSON.stringify(e)).not.toContain(key);
    expect(JSON.stringify(e)).not.toContain('tok.en');
  });

  // Task 1.33 / DL-29 / Q-1-52: errors that arrive on a *poll* (HTTP 200 task body) decide auto-retry via `retryable` + code.
  it.each([
    'OutputVideoSensitiveContentDetected',
    'OutputVideoSensitiveContentDetected.PolicyViolation',
    'OutputAudioSensitiveContentDetected',
  ])('poll-time %s is content_rejected and never retryable', (code) => {
    const e = mapBytePlusError(200, { error: { code, message: 'blocked' } }, 'after_send', 5);
    expect(e).toMatchObject({ code: 'content_rejected', retryable: false, providerCode: code });
  });

  it('a poll-time failure with an unmapped code is a retryable provider_error (07 §7 auto-retry class)', () => {
    expect(mapBytePlusError(200, { error: { code: 'InternalServiceError', message: 'oops' } }, 'after_send')).toMatchObject({ code: 'provider_error', retryable: true });
    expect(mapBytePlusError(200, { error: { code: 'ServerOverloaded', message: 'busy' } }, 'after_send')).toMatchObject({ code: 'provider_overloaded', retryable: true });
  });
});
