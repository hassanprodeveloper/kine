// promptSwitchesOf (V10-T06): the one reader of `project.settings_json.promptSwitches`. The shot prompt formatter reads it, so preview and Generate agree.
// Missing row or corrupt JSON read as both on.
import type { SqliteDb } from '../db/sqlite';
import { DEFAULT_PROMPT_SWITCHES, parsePromptSwitches, type PromptSwitches } from '@kine/schema';

export function promptSwitchesOf(sqlite: SqliteDb): PromptSwitches {
  const row = sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string | null } | undefined;
  if (row === undefined || row.s === null) return { ...DEFAULT_PROMPT_SWITCHES };
  try {
    return parsePromptSwitches(JSON.parse(row.s));
  } catch {
    return { ...DEFAULT_PROMPT_SWITCHES };
  }
}
