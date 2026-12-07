// treatment.differ (V5-T06, DL-121): advisory comparison of this film's treatment with other films or an example. Read-only;
// never opens another film's database (only `context/treatment.json`).
import { desc, eq } from 'drizzle-orm';
import { parsePreferencesJson, TreatmentDifferPayloadSchema, TreatmentDifferResultSchema, type Treatment } from '@kine/schema';
import { projects } from '../app/schema';
import { kineError } from '../errors';
import { COPIED_STRUCTURE_AT, SIMILAR_LOGLINE_AT, differ, structureFingerprint } from '../lint/differ';
import { makeRegistryPathResolver } from '../project/registry-path';
import { readTreatment } from '../treatment/store';
import { defineQuery } from './define';

const MAX_FILMS = 20;
type Against = { kind: 'film'; projectId: string; name: string } | { kind: 'example' };

export const query = defineQuery({
  type: 'treatment.differ',
  payload: TreatmentDifferPayloadSchema,
  result: TreatmentDifferResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const mine = readTreatment(open.root);
    if (mine === null) return { compared: 0, findings: [] };
    const row = open.db.sqlite.prepare('SELECT preferences_json AS p FROM project').get() as { p: string } | undefined;
    const pref = parsePreferencesJson(row?.p ?? null).fields.lengthSec;
    const a = structureFingerprint(mine.treatment, typeof pref === 'number' ? pref : null);

    const others: { against: Against; treatment: Treatment }[] = [];
    if (payload.example !== undefined) {
      others.push({ against: { kind: 'example' }, treatment: payload.example });
    } else {
      const { orm } = ctx.engine.get('appDb');
      const resolvePath = makeRegistryPathResolver(ctx.engine.paths);
      const rows = orm.select().from(projects).where(eq(projects.kind, 'project')).orderBy(desc(projects.lastOpenedAt), projects.name).all();
      for (const r of rows) {
        if (others.length >= MAX_FILMS) break;
        if (r.id === ctx.projectId) continue;
        const file = readTreatment(resolvePath(r.absPath));
        if (file !== null) others.push({ against: { kind: 'film', projectId: r.id, name: r.name }, treatment: file.treatment });
      }
    }

    const findings: { code: 'copied_structure' | 'similar_logline'; against: Against; score: number; message: string }[] = [];
    for (const o of others) {
      const { structureScore, loglineScore } = differ(a, structureFingerprint(o.treatment, null));
      const label = o.against.kind === 'film' ? `“${o.against.name}”` : 'the example';
      if (structureScore >= COPIED_STRUCTURE_AT) findings.push({ code: 'copied_structure', against: o.against, score: structureScore, message: `The beat structure closely matches ${label}.` });
      if (loglineScore >= SIMILAR_LOGLINE_AT) findings.push({ code: 'similar_logline', against: o.against, score: loglineScore, message: `The logline is very similar to ${label}.` });
    }
    return { compared: others.length, findings };
  },
});
