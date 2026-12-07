// `project.snapshot` (03 §4, Q-1-50): base `project` + `lastSeq`, then one top-level key per contributor
// file in `project-snapshot/<entity>.ts` (each exports `contributor`). Later slices add files only.
import { parseBenchmarkJson, parsePreferencesJson, parseStyleLockJson, parseStylePolicyJson, ProjectRowSchema, ProjectSnapshotPayloadSchema, ProjectSnapshotResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import type { ProjectDb } from '../project/db';
import { defineQuery } from './define';

export interface SnapshotContributor {
  /** Top-level key in the snapshot; must match its `snapshot/<entity>.ts` section schema. */
  key: string;
  read(db: ProjectDb): unknown;
}

type ContributorFile = { contributor?: SnapshotContributor };

export function buildContributors(files: Record<string, ContributorFile>): SnapshotContributor[] {
  const seen = new Set<string>();
  const out: SnapshotContributor[] = [];
  for (const file of Object.keys(files).sort()) {
    const c = files[file]?.contributor;
    if (c === undefined) continue;
    if (seen.has(c.key)) throw new Error(`duplicate snapshot contributor "${c.key}" (${file})`);
    seen.add(c.key);
    out.push(c);
  }
  return out;
}

const contributors = buildContributors(
  import.meta.glob<ContributorFile>(['./project-snapshot/*.ts', '!./project-snapshot/*.test.ts'], { eager: true }),
);

export const query = defineQuery({
  type: 'project.snapshot',
  payload: ProjectSnapshotPayloadSchema,
  result: ProjectSnapshotResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const { db } = open;
    // One read transaction: the sections and `lastSeq` describe the same instant (03 §5 snapshot + subscribe).
    return db.sqlite.transaction(() => {
      const row = ProjectRowSchema.parse(db.sqlite.prepare('SELECT * FROM project').get());
      const out: Record<string, unknown> = {
        project: {
          id: row.id,
          name: row.name,
          slug: row.slug,
          schema_version: row.schema_version,
          settings: row.settings_json,
          style: row.style_json,
          brief: row.brief_json,
          video_type: row.video_type,
          preferences: parsePreferencesJson(row.preferences_json),
          benchmark: parseBenchmarkJson(row.benchmark_json),
          style_policy: parseStylePolicyJson(row.style_policy_json),
          style_lock: parseStyleLockJson(row.style_lock_json),
          script_locked_version_id: row.script_locked_version_id,
          paused_reason: row.paused_reason,
          created_at: row.created_at,
          updated_at: row.updated_at,
        },
        lastSeq: open.events.store.lastSeq(),
      };
      for (const c of contributors) out[c.key] = c.read(db);
      return out as never;
    })();
  },
});
