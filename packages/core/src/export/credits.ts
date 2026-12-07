// Deliverable manifest (V11-T03, 10 §7): the credits ledger (V12-T06) plus the shots that use each model, for hand-over. Fills no licence text.
import type { DeliverableManifest } from '@kine/schema';
import { readCreditsLedger } from '../credits/ledger';
import type { SqliteDb } from '../db/sqlite';
import { writeTextAtomic } from '../storage/atomic';

const pad = (n: number, w: number): string => String(n).padStart(w, '0');

/** `S012_SH03_T02` labels of the non-deleted takes, grouped by model id (scene and shot orders are 1-based, as in clip names). */
function takeLabels(sqlite: SqliteDb): Map<string, string[]> {
  const rows = sqlite
    .prepare(
      `SELECT sc.id AS scene_id, sh.id AS shot_id, t.number AS number, t.model_id AS model_id
       FROM scene sc JOIN shot sh ON sh.scene_id = sc.id
       JOIN card c ON c.shot_id = sh.id AND c.deleted_at IS NULL
       JOIN take t ON t.card_id = c.id AND t.deleted_at IS NULL AND t.model_id IS NOT NULL
       ORDER BY sc.order_key COLLATE BINARY, sc.id, sh.order_key COLLATE BINARY, sh.id, t.number`,
    )
    .all() as { scene_id: string; shot_id: string; number: number; model_id: string }[];
  const sceneOrder = new Map<string, number>();
  const shotOrder = new Map<string, number>();
  const shotsIn = new Map<string, number>();
  const out = new Map<string, string[]>();
  for (const r of rows) {
    if (!sceneOrder.has(r.scene_id)) sceneOrder.set(r.scene_id, sceneOrder.size + 1);
    if (!shotOrder.has(r.shot_id)) {
      const n = (shotsIn.get(r.scene_id) ?? 0) + 1;
      shotsIn.set(r.scene_id, n);
      shotOrder.set(r.shot_id, n);
    }
    const label = `S${pad(sceneOrder.get(r.scene_id)!, 3)}_SH${pad(shotOrder.get(r.shot_id)!, 2)}_T${pad(r.number, 2)}`;
    out.set(r.model_id, [...(out.get(r.model_id) ?? []), label]);
  }
  return out;
}

export function buildDeliverableManifest(sqlite: SqliteDb, film: string, writtenAt: number = Date.now()): DeliverableManifest {
  const ledger = readCreditsLedger(sqlite);
  const labels = takeLabels(sqlite);
  return {
    version: 1,
    film,
    writtenAt,
    entries: ledger.entries.map((e) => ({
      kind: e.kind,
      name: e.name,
      source: e.source,
      licence: e.licence,
      ownership: e.ownership,
      cleared: e.cleared,
      note: e.note,
      usedBy: e.kind === 'model' && e.modelId !== null ? [...new Set(labels.get(e.modelId) ?? [])] : [],
    })),
    flags: ledger.flags,
  };
}

export function writeCreditsMarkdown(m: DeliverableManifest): string {
  const lines = [`# ${m.film}: credits`, ''];
  for (const e of m.entries) {
    const parts = [
      `${e.kind}: ${e.name}`,
      `source: ${e.source ?? 'not recorded'}`,
      `licence: ${e.licence ?? 'not recorded'}`,
      `ownership: ${e.ownership}`,
      `cleared: ${e.cleared ? 'yes' : 'no'}`,
    ];
    if (e.note !== null) parts.push(`note: ${e.note}`);
    if (e.usedBy.length > 0) parts.push(`used by: ${e.usedBy.join(', ')}`);
    lines.push(`- ${parts.join(' | ')}`);
  }
  if (m.entries.length === 0) lines.push('No entries.');
  if (m.flags.length > 0) lines.push('', '## Open flags', '', ...m.flags.map((f) => `- ${f.message}`));
  return `${lines.join('\n')}\n`;
}

/** Writes `deliverable/manifest.json` and `deliverable/CREDITS.md` (each atomic, 10 §4). */
export function writeDeliverableManifest(root: string, m: DeliverableManifest): void {
  writeTextAtomic(root, 'deliverable/manifest.json', `${JSON.stringify(m, null, 2)}\n`);
  writeTextAtomic(root, 'deliverable/CREDITS.md', writeCreditsMarkdown(m));
}
