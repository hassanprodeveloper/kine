// LlmStatusService: runs backend checks, caches the result in app.db settings (`llm.status`) and emits the
// `llm.status` app event when it changes (08 §1, 03 §2). One shape for cache, event and snapshot (Q-1-73).
import { LlmStatusSchema, LlmUsageLimitsSchema, type BackendStatus, type LlmStatusEvent, type LlmUsageLimits } from '@kine/schema';
import type { SettingsRepo } from '../app/settings';
import type { EventLog } from '../events/log';
import type { LlmBackend } from './backend';

export interface LlmStatusDeps {
  backend(): LlmBackend;
  settings: SettingsRepo;
  /** Lazy: `appEvents` is provided by another module (1.08b). */
  events(): EventLog;
  /** Runs `fn` inside the app.db transaction that also holds the event rows. */
  tx<T>(fn: () => T): T;
  now(): number;
}

const EXPIRY_WARN_DAYS = 10;

/** 08 §2: warn in Settings when the login expires in under 10 days. Unparseable values never warn. */
export function loginExpiresSoon(loginExpiresAt: string | number | null | undefined, now: number): boolean {
  if (loginExpiresAt === null || loginExpiresAt === undefined) return false;
  const at = typeof loginExpiresAt === 'number' ? loginExpiresAt : Date.parse(loginExpiresAt);
  return Number.isFinite(at) && at - now < EXPIRY_WARN_DAYS * 86_400_000;
}

/** Key-order independent JSON (settings.get re-emits keys in zod schema order). */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** CLI-printed expiry (ISO string or epoch ms, format UNVERIFIED) -> epoch ms, or undefined. */
function expiryMs(v: BackendStatus['loginExpiresAt']): number | undefined {
  if (v === null || v === undefined) return undefined;
  const ms = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(ms) ? ms : undefined;
}

/**
 * BackendStatus (detect + auth) -> the 03 §2 payload. `prev` supplies auth only when this check neither
 * learned it nor failed: a check that errored without an auth state must not keep a stale `signed_in`.
 */
export function toLlmStatus(s: BackendStatus, prev: LlmStatusEvent | null, now: number, isDefault = true): LlmStatusEvent {
  const keepPrev = s.auth === undefined && s.error === undefined && s.status !== 'not_installed';
  const out: LlmStatusEvent = {
    backend: s.backend,
    installed: s.status !== 'not_installed',
    version: s.version,
    missingFlags: s.missingFlags,
    resetAt: s.auth === undefined ? (keepPrev ? (prev?.resetAt ?? null) : null) : (s.resetAt ?? null),
    isDefault,
  };
  if (s.status !== 'not_installed') out.compatibility = s.status === 'outdated' ? 'outdated' : 'ok';
  const auth = s.auth ?? (keepPrev ? prev?.auth : undefined);
  if (auth !== undefined) out.auth = auth;
  const method = s.authMethod ?? (keepPrev ? prev?.authMethod : undefined);
  if (method !== undefined) out.authMethod = method;
  const learnedNothing = s.error === undefined && s.status !== 'not_installed';
  const expires = s.loginExpiresAt !== undefined ? expiryMs(s.loginExpiresAt) : learnedNothing ? prev?.loginExpiresAt : undefined;
  if (expires !== undefined) {
    out.loginExpiresAt = expires;
    out.loginExpiresSoon = loginExpiresSoon(expires, now);
  }
  return LlmStatusSchema.parse(out);
}

export class LlmStatusService {
  constructor(private readonly d: LlmStatusDeps) {}

  current(): LlmStatusEvent | null {
    return this.d.settings.get('llm.status');
  }

  /** `llm.detect`: detection + auth check. */
  async refresh(): Promise<BackendStatus> {
    return this.apply(await this.d.backend().checkAuth());
  }

  /** `llm.test`: the user-triggered ping. */
  async test(): Promise<BackendStatus> {
    return this.apply(await this.d.backend().test());
  }

  /** `llm.setPath`: store the override, then re-detect. */
  async setPath(path: string): Promise<BackendStatus> {
    const cur = this.d.settings.get('llm.claude-cli');
    this.d.settings.set('llm.claude-cli', { ...cur, path });
    return this.refresh();
  }

  /**
   * A step run reported the CLI signed out while the last check said signed in: the run is the fresher evidence, so the
   * cached status follows it (the next `llm.detect` re-checks). Other errors leave the status alone.
   */
  noteRunError(error: { code: string }): void {
    if (error.code !== 'llm_signed_out') return;
    const prev = this.current();
    if (prev === null || prev.auth === 'signed_out') return;
    const next = LlmStatusSchema.parse({ ...prev, auth: 'signed_out' });
    const events = this.d.events();
    events.transaction(this.d.tx, () => {
      this.d.settings.set('llm.status', next);
      events.emit([{ type: 'llm.status', entityId: next.backend, data: next }]);
    });
  }

  /** DL-81: the stored usage reading, or null before the first. */
  usageLimits(): LlmUsageLimits | null {
    return this.d.settings.get('llm.usageLimits');
  }

  /** DL-81: persist the latest reading (survives restarts) and emit `llm.usageLimits`, once per reading. */
  noteUsageLimits(limits: LlmUsageLimits): void {
    const next = LlmUsageLimitsSchema.parse(limits);
    const events = this.d.events();
    events.transaction(this.d.tx, () => {
      this.d.settings.set('llm.usageLimits', next);
      events.emit([{ type: 'llm.usageLimits', entityId: next.backend, data: next }]);
    });
  }

  openLogin(): Promise<void> {
    return this.d.backend().openLogin();
  }

  private apply(s: BackendStatus): BackendStatus {
    const prev = this.current();
    const next = toLlmStatus(s, prev, this.d.now());
    if (canonical(next) !== canonical(prev)) {
      const events = this.d.events();
      // `tx` is the app.db transaction runner: listeners fire only after it commits (EventLog.transaction).
      events.transaction(this.d.tx, () => {
        this.d.settings.set('llm.status', next);
        events.emit([{ type: 'llm.status', entityId: next.backend, data: next }]);
      });
    }
    return s;
  }
}
