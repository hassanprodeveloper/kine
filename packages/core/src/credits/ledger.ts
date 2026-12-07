// readCreditsLedger (V12-T06, 02 `credit_entry`): stored rows plus derived rows not yet stored, with flags. Read-only; fills no licence text.
import type { CreditsLedger } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

type Entry = CreditsLedger['entries'][number];
interface Row {
  id: string; kind: Entry['kind']; name: string; source: string | null; licence: string | null; ownership: Entry['ownership'];
  asset_id: string | null; model_id: string | null; cleared: number; note: string | null;
}

export function readCreditsLedger(sqlite: SqliteDb): CreditsLedger {
  const stored = sqlite.prepare('SELECT id, kind, name, source, licence, ownership, asset_id, model_id, cleared, note FROM credit_entry ORDER BY created_at, id').all() as Row[];
  const entries: Entry[] = stored.map((r) => ({
    key: `stored:${r.id}`, stored: true, id: r.id, kind: r.kind, name: r.name, source: r.source, licence: r.licence, ownership: r.ownership,
    assetId: r.asset_id, modelId: r.model_id, cleared: r.cleared === 1, note: r.note,
  }));
  const haveModel = new Set(stored.map((r) => r.model_id).filter((m): m is string => m !== null));
  const haveAsset = new Set(stored.map((r) => r.asset_id).filter((a): a is string => a !== null));
  const derived = (e: Pick<Entry, 'key' | 'kind' | 'name' | 'ownership' | 'assetId' | 'modelId'>): Entry => ({
    ...e, stored: false, id: null, source: null, licence: null, cleared: false, note: null,
  });
  const models = sqlite
    .prepare('SELECT DISTINCT provider, model_id FROM take WHERE model_id IS NOT NULL AND deleted_at IS NULL ORDER BY provider, model_id')
    .all() as { provider: string | null; model_id: string }[];
  for (const m of models) {
    if (haveModel.has(m.model_id)) continue;
    entries.push(derived({ key: `model:${m.provider ?? ''}/${m.model_id}`, kind: 'model', name: m.model_id, ownership: 'generated', assetId: null, modelId: m.model_id }));
  }
  const assets = sqlite.prepare("SELECT id, rel_path FROM asset WHERE origin = 'imported' ORDER BY created_at, id").all() as { id: string; rel_path: string }[];
  for (const a of assets) {
    if (haveAsset.has(a.id)) continue;
    entries.push(derived({ key: `asset:${a.id}`, kind: 'asset', name: a.rel_path.split('/').pop() ?? a.rel_path, ownership: 'user_owned', assetId: a.id, modelId: null }));
  }
  const flags: CreditsLedger['flags'] = [];
  for (const e of entries) {
    if (e.licence === null) flags.push({ code: 'licence_missing', key: e.key, message: `${e.name}: no licence written` });
    if (!e.cleared) flags.push({ code: 'not_cleared', key: e.key, message: `${e.name}: not confirmed against the rights red lines` });
    if (e.ownership === 'user_owned') flags.push({ code: 'user_owned', key: e.key, message: `${e.name}: confirm you hold the rights` });
  }
  return { entries, flags };
}
