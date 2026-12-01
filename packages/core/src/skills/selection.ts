// Saved picker selections (11 §5): project `kv` `skills.selection:<targetId>:<stepId>`, or the Home app setting.
export const HOME_STEP = 'studio.refinePrompt';
export const selectionKey = (targetId: string, stepId: string): string => `skills.selection:${targetId}:${stepId}`;

interface KvDb {
  sqlite: { prepare(sql: string): { get(...a: unknown[]): unknown; run(...a: unknown[]): unknown } };
}

const clean = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function readProjectSelection(db: KvDb, targetId: string, stepId: string): string[] {
  const r = db.sqlite.prepare('SELECT value_json AS v FROM kv WHERE key = ?').get(selectionKey(targetId, stepId)) as { v: string } | undefined;
  if (r === undefined) return [];
  try {
    return clean(JSON.parse(r.v));
  } catch {
    return [];
  }
}

export function writeProjectSelection(db: KvDb, targetId: string, stepId: string, names: readonly string[]): void {
  db.sqlite
    .prepare('INSERT INTO kv (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json')
    .run(selectionKey(targetId, stepId), JSON.stringify([...new Set(names)]));
}
