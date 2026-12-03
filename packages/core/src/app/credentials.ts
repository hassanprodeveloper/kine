// credentials table access (02 §4, 12 §2). The ciphertext never leaves this module's `get`;
// `list` returns metadata only. Only the engine touches app.db (01 §1).
import { and, eq } from 'drizzle-orm';
import type { AppDb } from './db';
import { credentials } from './schema';

export type CredentialKind = 'api_key' | 'access_key' | 'secret_key';
export type CredentialStatus = 'untested' | 'valid' | 'invalid' | 'quota';

export interface CredentialMeta {
  provider: string;
  kind: CredentialKind;
  /** null when no last4 was stored (key shorter than 12 characters, Q-1-76). */
  last4: string | null;
  status: CredentialStatus;
  testedAt: number | null;
}
export interface CredentialRow extends CredentialMeta {
  ciphertext: Buffer;
}

export interface CredentialsRepo {
  /** Upsert; resets status to `untested`. */
  save(provider: string, kind: CredentialKind, ciphertext: Buffer, last4: string | null): void;
  get(provider: string, kind: CredentialKind): CredentialRow | null;
  /** Metadata only, no ciphertext (snapshots, 12 §2 "Renderer"). */
  list(): CredentialMeta[];
  updateCiphertext(provider: string, kind: CredentialKind, ciphertext: Buffer): void;
  setStatus(provider: string, kind: CredentialKind, status: CredentialStatus, testedAt: number | null): void;
  remove(provider: string, kind: CredentialKind): void;
}

export function createCredentialsRepo(db: AppDb): CredentialsRepo {
  const key = (provider: string, kind: CredentialKind) =>
    and(eq(credentials.provider, provider), eq(credentials.kind, kind));
  return {
    save(provider, kind, ciphertext, last4Value) {
      const last4 = last4Value ?? ''; // NOT NULL column: '' means none
      db.orm
        .insert(credentials)
        .values({ provider, kind, ciphertext, last4, status: 'untested', testedAt: null })
        .onConflictDoUpdate({
          target: [credentials.provider, credentials.kind],
          set: { ciphertext, last4, status: 'untested', testedAt: null },
        })
        .run();
    },
    get(provider, kind) {
      const row = db.orm.select().from(credentials).where(key(provider, kind)).get();
      return row === undefined ? null : { ...row, last4: row.last4 === '' ? null : row.last4 };
    },
    list() {
      return db.orm
        .select({
          provider: credentials.provider,
          kind: credentials.kind,
          last4: credentials.last4,
          status: credentials.status,
          testedAt: credentials.testedAt,
        })
        .from(credentials)
        .all()
        .map((r) => ({ ...r, last4: r.last4 === '' ? null : r.last4 }));
    },
    updateCiphertext(provider, kind, ciphertext) {
      db.orm.update(credentials).set({ ciphertext }).where(key(provider, kind)).run();
    },
    setStatus(provider, kind, status, testedAt) {
      db.orm.update(credentials).set({ status, testedAt }).where(key(provider, kind)).run();
    },
    remove(provider, kind) {
      db.orm.delete(credentials).where(key(provider, kind)).run();
    },
  };
}
