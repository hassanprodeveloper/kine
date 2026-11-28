import { describe, expect, it, vi } from 'vitest';
import { createSecretVault } from './vault.module';
import type { CredentialRow, CredentialsRepo } from './credentials';

function fakeRepo() {
  const rows = new Map<string, CredentialRow>();
  const k = (p: string, kind: string) => `${p}/${kind}`;
  const repo = {
    save: (provider: string, kind: CredentialRow['kind'], ciphertext: Buffer, last4: string) =>
      void rows.set(k(provider, kind), { provider, kind, ciphertext, last4, status: 'untested', testedAt: null }),
    get: (p: string, kind: string) => rows.get(k(p, kind)) ?? null,
    remove: (p: string, kind: string) => void rows.delete(k(p, kind)),
    updateCiphertext: (p: string, kind: string, c: Buffer) => {
      const r = rows.get(k(p, kind));
      if (r) r.ciphertext = c;
    },
  } as unknown as CredentialsRepo;
  return { repo, rows };
}

function fakeRpc(over: { available?: boolean; reEncrypt?: boolean } = {}) {
  const calls: Array<[string, unknown]> = [];
  const rpc = {
    call: vi.fn(async (method: string, params: Record<string, string>) => {
      calls.push([method, params]);
      if (method === 'secrets.encrypt') {
        if (over.available === false) throw new Error('Secure storage is not available on this system');
        return { ciphertextB64: Buffer.from(`enc(${params['plaintext']})`).toString('base64') };
      }
      const text = Buffer.from(params['ciphertextB64']!, 'base64').toString();
      return { plaintext: text.slice(4, -1), shouldReEncrypt: over.reEncrypt === true && text.startsWith('enc(') && !text.includes('v2') };
    }),
  };
  return { rpc: rpc as never, calls };
}

describe('secret vault', () => {
  it('save encrypts via rpc, stores a ciphertext blob + last4, never the plaintext', async () => {
    const { repo, rows } = fakeRepo();
    const { rpc } = fakeRpc();
    const v = createSecretVault({ repo, rpc });
    expect(await v.save('byteplus', 'api_key', 'sk-abcdef123')).toEqual({ last4: 'f123' }); // 12 chars
    const row = rows.get('byteplus/api_key')!;
    expect(row.last4).toBe('f123');
    expect(row.ciphertext.toString()).toBe('enc(sk-abcdef123)');
    expect(JSON.stringify({ last4: row.last4 })).not.toContain('sk-abc');
  });

  it('stores last4 = null for a key shorter than 12 characters (Q-1-76)', async () => {
    const { repo, rows } = fakeRepo();
    const v = createSecretVault({ repo, rpc: fakeRpc().rpc });
    expect(await v.save('byteplus', 'api_key', 'sk-abcdef12')).toEqual({ last4: null }); // 11 chars
    expect(rows.get('byteplus/api_key')!.last4).toBe(''); // NOT NULL column: '' means none (Q-1-76a)
  });

  it('save rejects and writes nothing when encryption is unavailable', async () => {
    const { repo, rows } = fakeRepo();
    const v = createSecretVault({ repo, rpc: fakeRpc({ available: false }).rpc });
    await expect(v.save('byteplus', 'api_key', 'k')).rejects.toThrow('Secure storage is not available on this system');
    expect(rows.size).toBe(0);
  });

  it('store.get decrypts once then serves from cache', async () => {
    const { repo } = fakeRepo();
    const { rpc, calls } = fakeRpc();
    const v = createSecretVault({ repo, rpc });
    await v.save('byteplus', 'api_key', 'secret-1');
    const fresh = createSecretVault({ repo, rpc }); // new session: empty cache
    expect(await fresh.store.get('byteplus', 'api_key')).toBe('secret-1');
    expect(await fresh.store.get('byteplus', 'api_key')).toBe('secret-1');
    expect(calls.filter(([m]) => m === 'secrets.decrypt')).toHaveLength(1);
  });

  it('store.get returns null when no row exists', async () => {
    const { repo } = fakeRepo();
    const v = createSecretVault({ repo, rpc: fakeRpc().rpc });
    expect(await v.store.get('byteplus', 'api_key')).toBeNull();
  });

  it('remove deletes the row and clears the cache', async () => {
    const { repo } = fakeRepo();
    const v = createSecretVault({ repo, rpc: fakeRpc().rpc });
    await v.save('byteplus', 'api_key', 'secret-1');
    expect(await v.store.get('byteplus', 'api_key')).toBe('secret-1');
    v.remove('byteplus', 'api_key');
    expect(await v.store.get('byteplus', 'api_key')).toBeNull();
  });

  it('shouldReEncrypt re-encrypts and stores the new ciphertext', async () => {
    const { repo, rows } = fakeRepo();
    const { rpc, calls } = fakeRpc({ reEncrypt: true });
    const v = createSecretVault({ repo, rpc });
    await v.save('byteplus', 'api_key', 'secret-1');
    const fresh = createSecretVault({ repo, rpc });
    expect(await fresh.store.get('byteplus', 'api_key')).toBe('secret-1');
    expect(calls.filter(([m]) => m === 'secrets.encrypt')).toHaveLength(2);
    expect(rows.get('byteplus/api_key')!.ciphertext.toString()).toBe('enc(secret-1)');
  });

  it('a failed re-encrypt still returns and caches the plaintext', async () => {
    const { repo, rows } = fakeRepo();
    repo.save('byteplus', 'api_key', Buffer.from('enc(secret-1)'), 'et-1');
    const rpc = {
      call: async (method: string) => {
        if (method === 'secrets.decrypt') return { plaintext: 'secret-1', shouldReEncrypt: true };
        throw new Error('encrypt failed');
      },
    };
    const v = createSecretVault({ repo, rpc: rpc as never });
    expect(await v.store.get('byteplus', 'api_key')).toBe('secret-1');
    expect(rows.get('byteplus/api_key')!.ciphertext.toString()).toBe('enc(secret-1)');
  });
});
