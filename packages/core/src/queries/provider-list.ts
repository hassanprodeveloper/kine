import { ProviderListPayloadSchema, ProviderListResultSchema, type ModelManifest } from '@kine/schema';
import type { z } from 'zod';
import type { CredentialMeta } from '../app/credentials';
import { familyLimits, createProviderSettingsRepo, type ProviderFamilySettings } from '../app/provider-settings';
import { projects } from '../app/schema';
import type { SqliteDb } from '../db/sqlite';
import { discoverKeyTests, type KeyTest } from '../providers/key-tests';
import { providerName } from '../providers/names';
import { providerState } from '../providers/state';
import { defineQuery } from './define';

type ProviderListResult = z.input<typeof ProviderListResultSchema>;
interface Counts {
  waitingJobs: number;
  running: number;
}

/**
 * Waiting = attempts paused with `provider_paused` (0 until S6-T05 sets it); running = `submitting`,
 * `generating` or `downloading` (U40). The provider is the take's (`take.provider`).
 */
export function countProviderAttempts(sqlite: SqliteDb, provider: string): Counts {
  const row = sqlite
    .prepare(
      `SELECT
         COALESCE(SUM(a.pause_reason = 'provider_paused'), 0) AS waiting,
         COALESCE(SUM(a.state IN ('submitting', 'generating', 'downloading')), 0) AS running
       FROM attempt a JOIN take t ON t.id = a.take_id WHERE t.provider = ?`,
    )
    .get(provider) as { waiting: number; running: number };
  return { waitingJobs: row.waiting, running: row.running };
}

/** Pure: one row per provider that has a key test (S6 rule 1). The key itself never enters this function. */
export function buildProviderList(input: {
  keyTests: ReadonlyMap<string, KeyTest>;
  models: readonly ModelManifest[];
  credentials: ReadonlyArray<Pick<CredentialMeta, 'provider' | 'kind' | 'last4' | 'status' | 'testedAt'>>;
  counts: (provider: string) => Counts;
  /** Stored `provider_settings` rows (V14-T09); none = every family at its manifest default. */
  stored?: readonly ProviderFamilySettings[];
}): ProviderListResult {
  return {
    providers: [...input.keyTests.keys()].map((id) => {
      const key = input.credentials.find((c) => c.provider === id && c.kind === 'api_key');
      const { state, reason } = providerState(key?.status ?? null);
      return {
        id,
        name: providerName(id),
        modelSummary: input.models
          .filter((m) => m.provider === id)
          .map((m) => m.displayName)
          .join(', '),
        state,
        reason,
        last4: key?.last4 ?? null,
        testedAt: key?.testedAt ?? null,
        ...input.counts(id),
        settings: [...new Set(input.models.filter((m) => m.provider === id).map((m) => m.family))].map((family) => {
          const row = (input.stored ?? []).find((r) => r.provider === id && r.family === family);
          const lim = familyLimits(input.models, id, family)!;
          return { family, concurrency: row?.concurrency ?? null, accountTier: row?.accountTier ?? null, enabled: row?.enabled ?? true, ...lim };
        }),
        spend: null, // only an adapter that reports spend sets it; none does (PV5, U39)
      };
    }),
  };
}

export const query = defineQuery({
  type: 'provider.list',
  payload: ProviderListPayloadSchema,
  result: ProviderListResultSchema,
  stream: 'app',
  handle(ctx) {
    const { engine } = ctx;
    // Open projects only: the registry lists every project, `current` answers for the open ones.
    const open = engine
      .get('appDb')
      .orm.select({ id: projects.id })
      .from(projects)
      .all()
      .flatMap((r) => {
        const p = engine.get('projects').current(r.id);
        return p === undefined ? [] : [p.db.sqlite];
      });
    return buildProviderList({
      keyTests: discoverKeyTests(),
      models: engine.get('catalog').models(),
      credentials: engine.get('credentials').list(),
      stored: createProviderSettingsRepo(engine.get('appDb')).list(),
      counts: (id) =>
        open.reduce<Counts>(
          (n, sqlite) => {
            const c = countProviderAttempts(sqlite, id);
            return { waitingJobs: n.waitingJobs + c.waitingJobs, running: n.running + c.running };
          },
          { waitingJobs: 0, running: 0 },
        ),
    });
  },
});
