// Engine side of the vault (12 §2, Q-1-28): ciphertext rows in app.db, encrypt/decrypt through the
// host RPC (main owns safeStorage), per-session in-memory plaintext cache, no plaintext fallback.
import { createHostRpcClient, unavailableHostChannel, type HostRpcClient } from '../host/host-rpc';
import type { SecretKind, SecretStore } from '../host/ports';
import { defineModule } from '../modules';
import { createCredentialsRepo, type CredentialsRepo } from './credentials';

export interface SecretVault {
  /** Encrypts via main, stores the row, caches the plaintext; returns what the renderer may see. */
  save(provider: string, kind: SecretKind, value: string): Promise<{ last4: string | null }>;
  /** Deletes the row and clears the cached plaintext (12 §2). */
  remove(provider: string, kind: SecretKind): void;
  readonly store: SecretStore;
}

declare module '../modules' {
  interface EngineServices {
    hostRpc: HostRpcClient;
    credentials: CredentialsRepo;
    secretVault: SecretVault;
  }
}

const MIN_LAST4_KEY_LENGTH = 12;

export function createSecretVault(deps: { repo: CredentialsRepo; rpc: HostRpcClient; onSecret?: (value: string) => void }): SecretVault {
  const { repo, rpc } = deps;
  const onSecret = deps.onSecret ?? ((): void => {});
  const cache = new Map<string, string>();
  const k = (provider: string, kind: SecretKind): string => `${provider}\u0000${kind}`;
  return {
    async save(provider, kind, value) {
      const { ciphertextB64 } = await rpc.call('secrets.encrypt', { plaintext: value });
      // Q-1-76: a short key would expose most of itself, so last4 is kept only for keys >= 12 chars.
      // The column is NOT NULL (migration 0000), so "no last4" is stored as '' and surfaced as null.
      const last4 = value.length >= MIN_LAST4_KEY_LENGTH ? value.slice(-4) : null;
      repo.save(provider, kind, Buffer.from(ciphertextB64, 'base64'), last4 ?? '');
      cache.set(k(provider, kind), value);
      onSecret(value);
      return { last4 };
    },
    remove(provider, kind) {
      repo.remove(provider, kind);
      cache.delete(k(provider, kind));
    },
    store: {
      async get(provider, kind) {
        const hit = cache.get(k(provider, kind));
        if (hit !== undefined) return hit;
        const row = repo.get(provider, kind);
        if (row === null) return null;
        const { plaintext, shouldReEncrypt } = await rpc.call('secrets.decrypt', {
          ciphertextB64: row.ciphertext.toString('base64'),
        });
        if (shouldReEncrypt) {
          // Best effort (12 §2): a failed re-encrypt must not lose the key we just decrypted.
          try {
            const { ciphertextB64 } = await rpc.call('secrets.encrypt', { plaintext });
            repo.updateCiphertext(provider, kind, Buffer.from(ciphertextB64, 'base64'));
          } catch {
            /* keep the old ciphertext; retried on the next session */
          }
        }
        cache.set(k(provider, kind), plaintext);
        onSecret(plaintext);
        return plaintext;
      },
    },
  };
}

export const vaultModule = defineModule({
  id: 'vault',
  dependsOn: ['app-db', 'diagnostics'],
  init(ctx) {
    const rpc = createHostRpcClient(ctx.host.hostChannel ?? unavailableHostChannel, { now: () => ctx.now() });
    const repo = createCredentialsRepo(ctx.get('appDb'));
    const vault = createSecretVault({ repo, rpc, ...(ctx.has('diagnostics') ? { onSecret: (v: string) => ctx.get('diagnostics').registerSecret(v) } : {}) });
    ctx.provide('hostRpc', rpc);
    ctx.provide('credentials', repo);
    ctx.provide('secretVault', vault);
    ctx.provide('secretStore', vault.store);
  },
  stop(ctx) {
    if (ctx.has('hostRpc')) ctx.get('hostRpc').close();
  },
});

export default vaultModule;
