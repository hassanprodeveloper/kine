import { eq } from 'drizzle-orm';
import {
  APP_SETTINGS_KEYS,
  AppSettingsSchemas,
  type AppSettings,
  type AppSettingsKey,
} from '@kine/schema';
import type { AppDb } from './db';
import { KineErrorException, kineError } from '../errors';
import { settings } from './schema';

const internal = (message: string): KineErrorException =>
  kineError('internal', message, { scope: 'app' });

export interface SettingsRepo {
  get<K extends AppSettingsKey>(k: K): AppSettings[K];
  set<K extends AppSettingsKey>(k: K, v: AppSettings[K]): void;
  all(): AppSettings;
}

export function createSettingsRepo(db: AppDb): SettingsRepo {
  const get = <K extends AppSettingsKey>(k: K): AppSettings[K] => {
    const row = db.orm.select().from(settings).where(eq(settings.key, k)).get();
    let raw: unknown = undefined;
    if (row) {
      try {
        raw = JSON.parse(row.valueJson);
      } catch {
        throw internal(`settings row "${k}" is not valid JSON`);
      }
    }
    const r = AppSettingsSchemas[k].safeParse(raw);
    if (!r.success) throw internal(`settings row "${k}" failed validation: ${r.error.message}`);
    // cast: indexing the per-key schema map by a generic K widens to a union; r.data is that key's output type
    return r.data as AppSettings[K];
  };
  return {
    get,
    set(k, v) {
      const r = AppSettingsSchemas[k].safeParse(v);
      if (!r.success) throw internal(`invalid value for setting "${k}": ${r.error.message}`);
      const valueJson = JSON.stringify(r.data);
      db.orm
        .insert(settings)
        .values({ key: k, valueJson })
        .onConflictDoUpdate({ target: settings.key, set: { valueJson } })
        .run();
    },
    all() {
      const out: Record<string, unknown> = {};
      for (const k of APP_SETTINGS_KEYS) out[k] = get(k);
      // cast: `out` is filled for every key by get(k), each already zod-validated
      return out as AppSettings;
    },
  };
}
