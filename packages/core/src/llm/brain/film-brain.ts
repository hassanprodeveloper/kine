import { BrainSettingsSchema, type BrainSettings } from '@kine/schema';
import type { Database } from 'better-sqlite3';
import { DEFAULT_BRAIN } from '../registry';

/** The film's brain (DL-134); '{}' or an invalid stored value resolves to the default. */
export function readBrain(sqlite: Database): BrainSettings {
  const row = sqlite.prepare('SELECT brain_json AS j FROM project LIMIT 1').get() as { j: string } | undefined;
  if (!row) return DEFAULT_BRAIN;
  try {
    const parsed = BrainSettingsSchema.safeParse(JSON.parse(row.j));
    return parsed.success ? parsed.data : DEFAULT_BRAIN;
  } catch {
    return DEFAULT_BRAIN;
  }
}

export function writeBrain(tx: { sqlite: Database }, brain: BrainSettings): void {
  tx.sqlite.prepare('UPDATE project SET brain_json = ?').run(JSON.stringify(BrainSettingsSchema.parse(brain)));
}
