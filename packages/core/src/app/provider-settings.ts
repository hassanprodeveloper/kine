// provider_settings (02 §4, DL-08): per (provider, family) concurrency, account tier and enabled flag.
import { and, eq } from 'drizzle-orm';
import type { ModelManifest } from '@kine/schema';
import { kineError } from '../errors';
import type { AppDb } from './db';
import { providerSettings } from './schema';

export interface ProviderFamilySettings {
  provider: string;
  family: string;
  concurrency: number | null;
  accountTier: string | null;
  enabled: boolean;
}

export interface ProviderSettingsRepo {
  get(provider: string, family: string): ProviderFamilySettings | undefined;
  list(provider?: string): ProviderFamilySettings[];
  /** Merges the given fields over the stored row (or the defaults). */
  update(provider: string, family: string, patch: { concurrency?: number; accountTier?: string | null; enabled?: boolean }): void;
}

export function createProviderSettingsRepo(db: Pick<AppDb, 'orm'>): ProviderSettingsRepo {
  const get: ProviderSettingsRepo['get'] = (provider, family) =>
    db.orm.select().from(providerSettings).where(and(eq(providerSettings.provider, provider), eq(providerSettings.family, family))).get();
  return {
    get,
    list: (provider) => {
      const q = db.orm.select().from(providerSettings);
      return (provider === undefined ? q : q.where(eq(providerSettings.provider, provider))).all();
    },
    update(provider, family, patch) {
      const cur = get(provider, family) ?? { provider, family, concurrency: null, accountTier: null, enabled: true };
      const next = {
        provider,
        family,
        concurrency: patch.concurrency ?? cur.concurrency,
        accountTier: patch.accountTier === undefined ? cur.accountTier : patch.accountTier,
        enabled: patch.enabled ?? cur.enabled,
      };
      db.orm
        .insert(providerSettings)
        .values(next)
        .onConflictDoUpdate({ target: [providerSettings.provider, providerSettings.family], set: next })
        .run();
    },
  };
}

/** The family's manifest limits: the default and the documented maximum (null = account-dependent). Undefined: no such family. */
export function familyLimits(models: readonly ModelManifest[], provider: string, family: string): { concurrencyDefault: number; concurrencyMax: number | null } | undefined {
  const ms = models.filter((m) => m.provider === provider && m.family === family);
  if (ms.length === 0) return undefined;
  const maxes = ms.map((m) => m.limits.concurrencyMax);
  // DL-08: never above the documented maximum; one account-dependent (null) model makes the family's maximum the user's call.
  const concurrencyMax = maxes.some((x) => x === null) ? null : Math.min(...(maxes as number[]));
  return { concurrencyDefault: Math.min(...ms.map((m) => m.limits.concurrencyDefault)), concurrencyMax };
}

/** Throws `invalid_request` for an unknown family or a concurrency above a non-null maximum. */
export function assertConcurrency(models: readonly ModelManifest[], provider: string, family: string, concurrency: number): void {
  const lim = familyLimits(models, provider, family);
  if (lim === undefined) throw kineError('invalid_request', `unknown model family "${provider}/${family}"`, { scope: 'provider' });
  if (lim.concurrencyMax !== null && concurrency > lim.concurrencyMax)
    throw kineError('invalid_request', `concurrency ${concurrency} is above the documented maximum ${lim.concurrencyMax} for ${family}`, { scope: 'provider' });
}
