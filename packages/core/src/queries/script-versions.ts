// script.versions (03 §4, Q-1-99): every script_version row; text (from `script/vNNN.md`, inside the project) for the latest, the approved and the
// requested version only, so one result stays under the 4 MB message cap (Q-1-102).
import { readFileSync } from 'node:fs';
import { ScriptVersionsPayloadSchema, ScriptVersionsResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { resolveInside } from '../storage/paths';
import { defineQuery } from './define';

interface Row { id: string; version: number; source: 'pasted' | 'generated' | 'edited'; rel_path: string; sha256: string; created_at: number; approved_at: number | null }

export const query = defineQuery({
  type: 'script.versions',
  payload: ScriptVersionsPayloadSchema,
  result: ScriptVersionsResultSchema,
  stream: 'project',
  handle(ctx, { versionId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    const rows = open.db.sqlite.prepare('SELECT id, version, source, rel_path, sha256, created_at, approved_at FROM script_version ORDER BY version').all() as Row[];
    if (versionId !== undefined && !rows.some((r) => r.id === versionId)) throw kineError('invalid_request', `unknown script version ${versionId}`, { at: ctx.now });
    const latest = rows[rows.length - 1]?.id;
    return rows.map((r) => ({
      id: r.id,
      version: r.version,
      source: r.source,
      sha256: r.sha256,
      createdAt: r.created_at,
      approvedAt: r.approved_at,
      // Latest, approved and requested only (Q-1-102).
      ...(r.id === latest || r.approved_at !== null || r.id === versionId ? { text: readFileSync(resolveInside(open.root, r.rel_path), 'utf8') } : {}),
    }));
  },
});
