// Per-provider pause (PV4, 09 §3 "Provider paused"). No new store: a provider is paused while its saved API key's
// status is `invalid` (auth) or `quota`, so the pause survives a restart and `provider.list` shows the same state.
// Only the provider's NEW submits wait; polls and downloads of running jobs go on.
import type { CredentialsRepo, CredentialStatus } from '../app/credentials';
import type { EngineContext } from '../modules';
import type { EventLog } from '../events/log';

/** Error codes that pause a provider (09 §9). `permission_denied` is not one: it fails that attempt only (09:84). */
export type PausingCode = 'quota_exhausted' | 'auth_invalid';

export const pausingCode = (code: string): PausingCode | null => (code === 'quota_exhausted' || code === 'auth_invalid' ? code : null);

export interface ProviderPauses {
  isPaused(provider: string): boolean;
  /** Persists the pause through the credential status and announces `provider.status`. Idempotent. */
  pause(provider: string, code: PausingCode, at: number): void;
}

export interface ProviderPausesDeps {
  credentials: Pick<CredentialsRepo, 'get' | 'setStatus'>;
  events: Pick<EventLog, 'transaction' | 'emit'>;
  /** The app-db transaction runner, as the key-test commands use. */
  run(fn: () => void): void;
}

const PAUSED: ReadonlySet<CredentialStatus> = new Set(['invalid', 'quota']);

export function createProviderPauses(deps: ProviderPausesDeps): ProviderPauses {
  const isPaused = (provider: string): boolean => {
    const key = deps.credentials.get(provider, 'api_key');
    return key !== null && PAUSED.has(key.status);
  };
  return {
    isPaused,
    pause(provider, code, at) {
      if (deps.credentials.get(provider, 'api_key') === null) return;
      const status: CredentialStatus = code === 'quota_exhausted' ? 'quota' : 'invalid';
      if (deps.credentials.get(provider, 'api_key')?.status === status) return;
      deps.events.transaction(
        (fn) => deps.run(fn),
        () => {
          deps.credentials.setStatus(provider, 'api_key', status, at);
          deps.events.emit([{ type: 'provider.status', entityId: provider, data: { provider, state: 'paused', reason: code } }]);
        },
      );
    },
  };
}

/** O6 / PV6: true while the tracker is paused for being offline. Engines without a tracker (unit rigs) are online. */
export function isOffline(engine: EngineContext): boolean {
  const tracker = engine.get('tracker') as { stats(): { pauseReason: 'offline' | 'disk_full' | null } } | undefined;
  return tracker?.stats().pauseReason === 'offline';
}

/** True while the tracker is paused for low disk space (`disk_full`, 10 §11): downloads and submits wait for recovery. */
export function isDiskFull(engine: EngineContext): boolean {
  const tracker = engine.get('tracker') as { stats(): { pauseReason: 'offline' | 'disk_full' | null } } | undefined;
  return tracker?.stats().pauseReason === 'disk_full';
}
