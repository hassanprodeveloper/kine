// project.next (V2-T05, ST-05): the operations that can start now, in workflow order (operation table, then scene order), each with its
// `meta`. A blocked one carries `blockedBy {stage, reason}` in plain words. Read-only: never starts work, never calls a provider.
import type * as z from 'zod';
import { OperationMetaSchema, ProjectNextPayloadSchema, ProjectNextResultSchema, type OperationMeta } from '@kine/schema';
import { kineError } from '../errors';
import { providerName } from '../providers/names';
import { defineQuery } from './define';

type Item = z.output<typeof ProjectNextResultSchema>['next'][number];
type CommandFile = { command?: { type: string }; meta?: unknown };
/** Command type -> its static `meta` (the same files `meta.test.ts` checks). */
const commandMetas = (): Map<string, unknown> => {
  const files = import.meta.glob<CommandFile>(['../commands/*/*.ts', '!../commands/*/*.test.ts'], { eager: true });
  const out = new Map<string, unknown>();
  for (const m of Object.values(files)) if (m.command !== undefined) out.set(m.command.type, m.meta);
  return out;
};
const SATISFIED = new Set(['confirmed', 'skipped']);

export const query = defineQuery({
  type: 'project.next',
  payload: ProjectNextPayloadSchema,
  result: ProjectNextResultSchema,
  stream: 'project',
  handle(ctx): z.output<typeof ProjectNextResultSchema> {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const projectId = ctx.projectId as string;
    const metas = commandMetas();
    const meta = (c: string): OperationMeta => OperationMetaSchema.parse(metas.get(c));
    const status = (type: string, id: string, stage: string): string | undefined =>
      (sqlite.prepare('SELECT status FROM stage_record WHERE subject_type = ? AND subject_id = ? AND stage = ?').get(type, id, stage) as { status: string } | undefined)?.status;

    const hasScript = (sqlite.prepare('SELECT COUNT(*) AS n FROM script_version').get() as { n: number }).n > 0;
    const scenes = sqlite.prepare('SELECT id, approved_at AS a FROM scene ORDER BY order_key, id').all() as { id: string; a: number | null }[];
    const sceneStatus = (s: { id: string; a: number | null }): string => status('scene', s.id, 'scene') ?? (s.a !== null ? 'confirmed' : 'draft');
    const scenesStage = status('project', projectId, 'scenes');
    const out: Item[] = [];

    // Provider readiness (A-O8): status column only; no key decrypt, no provider call. Services are read lazily and a
    // missing one means no provider block (the hint is advisory).
    const providerBlock = (sceneId: string): { stage: string; reason: string } | undefined => {
      let catalog: { get(id: string): { provider: string } | undefined };
      let creds: { provider: string; status: string }[];
      let projectDefault: string | null | undefined;
      let appDefault: string | null;
      try {
        catalog = ctx.engine.get('catalog') as typeof catalog;
        creds = ctx.engine.has('credentials') ? (ctx.engine.get('credentials') as { list(): typeof creds }).list() : [];
        const row = sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined;
        projectDefault = (JSON.parse(row?.s ?? '{}') as { defaultVideoModel?: string | null }).defaultVideoModel;
        appDefault = (ctx.engine.get('settings') as { get(k: 'defaults'): { videoModel: string | null } }).get('defaults').videoModel;
        catalog.get('');
      } catch {
        return undefined;
      }
      const shotModels = (sqlite.prepare('SELECT model_id AS m FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(sceneId) as { m: string | null }[]).map((r) => r.m);
      const ids = shotModels.length === 0 ? [null] : shotModels;
      for (const id of ids) {
        const model = [id, projectDefault, appDefault].find((x) => x !== null && x !== undefined && x !== '');
        const provider = model === undefined || model === null ? undefined : catalog.get(model)?.provider;
        if (provider === undefined) continue;
        const rows = creds.filter((c) => c.provider === provider);
        const name = providerName(provider);
        if (rows.length === 0) return { stage: 'provider', reason: `Add a ${name} key in Providers first.` };
        if (rows.some((c) => c.status === 'invalid')) return { stage: 'provider', reason: `${name} is paused: the key was rejected. Resume it in Providers.` };
        if (rows.some((c) => c.status === 'quota')) return { stage: 'provider', reason: `${name} is paused: its quota is used up. Resume it in Providers.` };
      }
      return undefined;
    };

    // 1. Approve the script.
    if (status('project', projectId, 'script') !== 'confirmed') {
      out.push({
        command: 'script.approve',
        scope: { type: 'project', id: projectId },
        meta: meta('script.approve'),
        ...(hasScript ? {} : { blockedBy: { stage: 'script', reason: 'There is no script yet. Paste or write one first.' } }),
      });
    }
    // 2. Approve each scene that is not approved yet.
    for (const s of scenes) {
      if (SATISFIED.has(sceneStatus(s))) continue;
      const stale = scenesStage === 'needs_review';
      out.push({
        command: 'scene.approve',
        scope: { type: 'scene', id: s.id },
        meta: meta('scene.approve'),
        ...(stale ? { blockedBy: { stage: 'scenes', reason: 'The script changed after the scenes were made. Check the scenes first.' } } : {}),
      });
    }
    // 3. Draft shots for each approved scene.
    for (const s of scenes) {
      const st = sceneStatus(s);
      out.push({
        command: 'shots.generateDrafts',
        scope: { type: 'scene', id: s.id },
        meta: meta('shots.generateDrafts'),
        ...(SATISFIED.has(st)
          ? SATISFIED.has(status('scene', s.id, 'plan') ?? 'confirmed')
            ? (() => {
                const b = providerBlock(s.id);
                return b === undefined ? {} : { blockedBy: b };
              })()
            : { blockedBy: { stage: 'plan', reason: "Confirm this scene's plan first." } }
          : { blockedBy: { stage: 'scene', reason: 'Approve this scene first.' } }),
      });
    }
    // 4. A scene that is approved can be reopened.
    for (const s of scenes) {
      if (sceneStatus(s) !== 'confirmed') continue;
      out.push({ command: 'scene.reopen', scope: { type: 'scene', id: s.id }, meta: meta('scene.reopen') });
    }
    return { next: out };
  },
});
