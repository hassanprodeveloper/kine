import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import type { SecretVault } from '../../app/vault.module';
import { command as saveKey } from './save-key';
import { command as removeKey } from './remove-key';

function ctxWith(vault: Partial<SecretVault>) {
  const engine = { get: (k: string) => (k === 'secretVault' ? vault : undefined) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: ['*'] }, now: 1, engine };
}

describe('provider.saveKey', () => {
  it('delegates to the vault and returns last4 + untested only', async () => {
    const calls: unknown[] = [];
    const vault = { save: async (...a: unknown[]) => (calls.push(a), { last4: 'ef12' }) };
    const out = await saveKey.handle(ctxWith(vault), { provider: 'byteplus', kind: 'api_key', value: 'abcdef12' });
    expect(out).toEqual({ last4: 'ef12', status: 'untested' });
    expect(calls).toEqual([['byteplus', 'api_key', 'abcdef12']]);
    expect(JSON.stringify(out)).not.toContain('abcdef12');
  });

  it('returns last4 null for a short key', async () => {
    const vault = { save: async () => ({ last4: null }) };
    expect(await saveKey.handle(ctxWith(vault), { provider: 'byteplus', kind: 'api_key', value: 'short' })).toEqual({ last4: null, status: 'untested' });
  });

  it('propagates a vault failure (no plaintext fallback)', async () => {
    const vault = { save: async () => Promise.reject(new Error('unavailable')) };
    await expect(saveKey.handle(ctxWith(vault), { provider: 'byteplus', kind: 'api_key', value: 'v' })).rejects.toThrow('unavailable');
  });
});

describe('provider.removeKey', () => {
  it('removes the row and clears the cache through the vault', async () => {
    const calls: unknown[] = [];
    const out = await removeKey.handle(ctxWith({ remove: (...a: unknown[]) => void calls.push(a) }), { provider: 'byteplus', kind: 'api_key' });
    expect(out).toEqual({});
    expect(calls).toEqual([['byteplus', 'api_key']]);
  });
});
