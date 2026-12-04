// Draft first (V4-T08, DL-V4-T09): the per-call override beats the project default; no setting means draft first.
import type { ProjectSettings } from '@kine/schema';

export function wantsDraft(settings: Pick<ProjectSettings, 'draftDefault'>, override?: boolean | undefined): boolean {
  return override ?? settings.draftDefault ?? true;
}

/** Reads `project.settings_json` and applies `wantsDraft`; a malformed column counts as unset. */
export function wantsDraftFor(sqlite: { prepare(sql: string): { get(): unknown } }, override?: boolean | undefined): boolean {
  const row = sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined;
  let settings: Pick<ProjectSettings, 'draftDefault'> = {};
  try {
    const parsed = JSON.parse(row?.s ?? '{}') as { draftDefault?: unknown };
    if (typeof parsed.draftDefault === 'boolean') settings = { draftDefault: parsed.draftDefault };
  } catch {
    /* unset */
  }
  return wantsDraft(settings, override);
}

/** True when the manifest declares native drafts; read loosely so a bare stub manifest counts as none. */
export function hasNativeDraft(manifest: object): boolean {
  return (manifest as { capabilities?: { draft?: { kind?: string } } }).capabilities?.draft?.kind === 'native';
}
