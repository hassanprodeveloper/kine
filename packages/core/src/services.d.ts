// Parent-owned service declarations for same-wave consumers (Q-1-21). Types are merged types only.
import type { EventLog } from './events/log';
import type { SecretStore } from './host/ports';

declare module './modules' {
  interface EngineServices {
    /** App-stream event log (provided by 1.08b `app-stream.module`). */
    appEvents: EventLog;
    /** Engine side of the vault (provided by 1.10 `vault.module`, Q-1-28). */
    secretStore: SecretStore;
  }
}
