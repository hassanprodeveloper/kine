import { describe, expect, it, vi } from 'vitest';
import { SecretVault, type SafeStorageLike } from './secret-vault';

function fake(over: Partial<SafeStorageLike> = {}): SafeStorageLike {
  return {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(`E:${s}`),
    decryptStringAsync: async (b) => ({ shouldReEncrypt: false, result: b.toString().slice(2) }),
    ...over,
  };
}

describe('SecretVault', () => {
  it('encrypts to base64 of the Buffer returned by encryptStringAsync', async () => {
    const out = await new SecretVault(fake()).encrypt('k1');
    expect(Buffer.from(out.ciphertextB64, 'base64').toString()).toBe('E:k1');
  });

  it('refuses to encrypt when async encryption is unavailable (no plaintext fallback)', async () => {
    const enc = vi.fn(async () => Buffer.from('x'));
    const v = new SecretVault(fake({ isAsyncEncryptionAvailable: async () => false, encryptStringAsync: enc }));
    await expect(v.encrypt('k1')).rejects.toThrow('Secure storage is not available on this system');
    expect(enc).not.toHaveBeenCalled();
  });

  it('decrypts and passes shouldReEncrypt through', async () => {
    const v = new SecretVault(
      fake({ decryptStringAsync: async () => ({ shouldReEncrypt: true, result: 'plain' }) }),
    );
    expect(await v.decrypt(Buffer.from('E:plain').toString('base64'))).toEqual({ plaintext: 'plain', shouldReEncrypt: true });
  });

  it('decrypt failure and unavailability throw fixed messages without leaking input', async () => {
    const b64 = Buffer.from('E:zzSECRET').toString('base64');
    const bad = new SecretVault(fake({ decryptStringAsync: async () => Promise.reject(new Error('boom zzSECRET')) }));
    const e1 = await bad.decrypt(b64).catch((e: Error) => e);
    expect((e1 as Error).message).toBe('stored key could not be decrypted');
    const off = new SecretVault(fake({ isAsyncEncryptionAvailable: async () => false }));
    await expect(off.decrypt(b64)).rejects.toThrow(/unavailable/);
  });
});
