// shot.update (03 §3): prompt (`shot.prompt_override`, Q-1-19), duration, video model and settings (DL-93); the minimal ShotSpec follows prompt and duration.
import { ShotSpecSchema, ShotUpdatePayloadSchema, ShotUpdateResultSchema, type ModelManifest, type ParamSpec } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';
import { resolveVideoModelFor } from '../../domain/video-model';
import { durationProblem } from './create';
import { moveStage } from '../../stages/repo';
import { recordInverse } from '../../history/stack';
import { readCuts, writeCuts } from '../../domain/shot-cuts';

interface Row { prompt_override: string | null; model_id: string | null; spec_json: string; settings_json: string; duration_sec: number }

/** A catalog video manifest by id, else `invalid_request` (DL-93). */
export function catalogVideoManifest(ctx: HandlerCtx, modelId: string): ModelManifest {
  const m = ctx.engine.get('catalog').get(modelId);
  if (m === undefined || m.modality !== 'video') throw kineError('invalid_request', `${modelId} is not a video model`, { at: ctx.now });
  return m;
}

/** Why `value` does not fit the param, or null. */
function valueProblem(p: ParamSpec, value: unknown): string | null {
  if (p.type === 'bool') return typeof value === 'boolean' ? null : 'must be true or false';
  if (p.type === 'string') return typeof value === 'string' ? null : 'must be text';
  if (p.type === 'enum') {
    const ok = p.options?.some((o) => o.value === value) ?? false;
    return ok ? null : `must be one of ${(p.options ?? []).map((o) => String(o.value)).join(', ')}`;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a number';
  if (p.type === 'int' && !Number.isInteger(value)) return 'must be a whole number';
  if ((p.min !== undefined && value < p.min) || (p.max !== undefined && value > p.max)) return `must be between ${p.min ?? '-∞'} and ${p.max ?? '∞'}`;
  return null;
}

function checkSettings(ctx: HandlerCtx, manifest: ModelManifest, settings: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(settings)) {
    const p = manifest.params.find((x) => x.key === key);
    if (p === undefined || p.fixed === true || p.hidden === true) throw kineError('invalid_request', `${manifest.displayName} has no setting "${key}"`, { at: ctx.now });
    const problem = valueProblem(p, value);
    if (problem !== null) throw kineError('invalid_request', `Setting "${key}" ${problem}`, { at: ctx.now });
  }
}

/** The duration check of shot.create against a given manifest, as `preflight_failed`. */
export function checkDurationFor(ctx: HandlerCtx, manifest: ModelManifest, durationSec: number): void {
  const problem = durationProblem(manifest, durationSec);
  if (problem !== null) throw kineError('preflight_failed', problem, { at: ctx.now });
}

export const command = defineCommand({
  type: 'shot.update',
  payload: ShotUpdatePayloadSchema,
  result: ShotUpdateResultSchema,
  stream: 'project',
  handle(ctx, { shotId, prompt, durationSec, modelId, settings, clearOverride, spec: newSpec }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const data: Record<string, unknown> = {};
      const row = tx.sqlite.prepare('SELECT prompt_override, model_id, spec_json, settings_json, duration_sec FROM shot WHERE id = ?').get(shotId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      if (prompt !== undefined && clearOverride === true) throw kineError('invalid_request', 'prompt and clearOverride cannot be used together', { at: ctx.now });
      if (prompt === undefined && durationSec === undefined && modelId === undefined && settings === undefined && clearOverride === undefined && newSpec === undefined) return { shotId };
      // DL-105 (3): the cuts follow the shot. A prompt needs a one-cut shot; a new duration moves the last cut's end.
      const cuts = prompt !== undefined || durationSec !== undefined || newSpec !== undefined ? readCuts(tx.sqlite, shotId) ?? [] : [];
      if ((prompt !== undefined || newSpec !== undefined) && cuts.length > 1) throw kineError('invalid_request', 'multi_cut: edit the cuts instead', { at: ctx.now });
      const last = cuts.at(-1);
      if (durationSec !== undefined && cuts.length > 1 && last !== undefined && durationSec <= last.startSec) {
        throw kineError('invalid_request', `cuts_tiling: duration ${durationSec} is not after the last cut's start ${last.startSec}`, { at: ctx.now });
      }
      const newModelId = modelId === undefined ? row.model_id : modelId;
      const newDuration = durationSec ?? row.duration_sec;
      if (modelId !== undefined) {
        const manifest = modelId === null ? resolveVideoModelFor(ctx.engine, tx.sqlite, null) : catalogVideoManifest(ctx, modelId);
        checkDurationFor(ctx, manifest, newDuration);
      } else if (durationSec !== undefined) {
        checkDurationFor(ctx, resolveVideoModelFor(ctx.engine, tx.sqlite, row.model_id), durationSec);
      }
      let mergedSettings: Record<string, unknown> | undefined;
      if (settings !== undefined) {
        checkSettings(ctx, newModelId === null ? resolveVideoModelFor(ctx.engine, tx.sqlite, null) : catalogVideoManifest(ctx, newModelId), settings);
        mergedSettings = { ...(JSON.parse(row.settings_json) as Record<string, unknown>), ...settings };
        data['settings'] = mergedSettings;
      }
      if (modelId !== undefined) data['model_id'] = modelId;
      // V14-T10: a whole spec (an accepted rewrite) replaces the stored one; its duration stays the shot's own.
      const spec: Record<string, unknown> = newSpec === undefined ? (JSON.parse(row.spec_json) as Record<string, unknown>) : { ...newSpec, durationSec: row.duration_sec };
      if (prompt !== undefined) {
        spec['subjectAction'] = prompt;
        data['prompt_override'] = prompt;
      }
      if (clearOverride === true) data['prompt_override'] = null;
      if (durationSec !== undefined) {
        spec['durationSec'] = durationSec;
        data['duration_sec'] = durationSec;
      }
      const back: Record<string, unknown> = {};
      const oldSpec = JSON.parse(row.spec_json) as Record<string, unknown>;
      const oldPrompt = row.prompt_override ?? oldSpec['subjectAction'];
      if (prompt !== undefined && typeof oldPrompt === 'string') back['prompt'] = oldPrompt; // shortcut: a prompt that never existed cannot be cleared
      if (clearOverride === true && row.prompt_override !== null) back['prompt'] = row.prompt_override; // shortcut: undo on a multi-cut shot is refused (prompt needs one cut)
      if (durationSec !== undefined) back['durationSec'] = row.duration_sec;
      if (newSpec !== undefined) {
        const was = ShotSpecSchema.safeParse(oldSpec);
        if (was.success) back['spec'] = was.data; // shortcut: a stored spec that is not a full ShotSpec is not restored on undo
      }
      if (modelId !== undefined) back['modelId'] = row.model_id;
      if (settings !== undefined) {
        const was = JSON.parse(row.settings_json) as Record<string, unknown>;
        // shortcut: a setting that was unset before is not removed on undo
        back['settings'] = Object.fromEntries(Object.keys(settings).filter((k) => k in was).map((k) => [k, was[k]]));
      }
      if (Object.keys(back).length > 0) recordInverse(open, 'shot.update', { type: 'shot.update', payload: { shotId, ...back } }, { type: 'shot.update', payload: { shotId, prompt, durationSec, modelId, settings, clearOverride, spec: newSpec } });
      tx.sqlite
        .prepare('UPDATE shot SET prompt_override = ?, duration_sec = COALESCE(?, duration_sec), spec_json = ?, model_id = ?, settings_json = ? WHERE id = ?')
        .run(clearOverride === true ? null : prompt ?? row.prompt_override, durationSec ?? null, JSON.stringify(spec), newModelId, mergedSettings === undefined ? row.settings_json : JSON.stringify(mergedSettings), shotId);
      if (last !== undefined) {
        const next = cuts.map((c) => ({ ...c }));
        if (newSpec !== undefined) {
          // DL-105 (3): a one-cut shot's cut follows the new spec.
          const first = next[0]!;
          next[0] = { ...first, framing: newSpec.shotSize, angle: newSpec.cameraAngle, move: newSpec.cameraMovement, action: newSpec.subjectAction === '' ? first.action : newSpec.subjectAction, refs: newSpec.references };
        }
        if (prompt !== undefined) next[0] = { ...next[0]!, action: prompt };
        if (durationSec !== undefined) next[next.length - 1] = { ...next[next.length - 1]!, endSec: durationSec };
        writeCuts(tx, shotId, next);
      }
      open.events.emit([{ type: 'shot.upserted', entityId: shotId, data: { ...data, spec } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      if ((settings !== undefined || modelId !== undefined) && ctx.projectId !== undefined) {
        // V13-T08: a model or setting change outdates a shot stage that holds results (this shot only); never creates a record.
        const rec = tx.sqlite.prepare("SELECT status FROM stage_record WHERE subject_type = 'shot' AND subject_id = ? AND stage = 'shot'").get(shotId) as { status: string } | undefined;
        if (rec !== undefined && ['draft', 'awaiting_confirmation', 'confirmed'].includes(rec.status)) {
          const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) };
          moveStage(tx.orm, env, { subjectType: 'shot', subjectId: shotId, stage: 'shot', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
        }
      }
      return { shotId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
