// shot.create (03 §3, 04 §2): one transaction writes the shot and its `shot_video` card on the scene's Shots node (cards
// before jobs; W22: no `shot` node and no `scene:<id>` canvas). Thin path (Q-1-19): the manual prompt is
// `shot.prompt_override`; `spec_json` holds a minimal valid ShotSpec.
import { ShotCreatePayloadSchema, ShotCreateResultSchema, type ModelManifest, type ShotCut, type ShotSpec } from '@kine/schema';
import { ulid } from 'ulid';
import { orderKeyBetween } from '../../domain/order-key';
import { resolveVideoModelFor } from '../../domain/video-model';
import { kineError } from '../../errors';
import { defaultRequest, evaluateRules } from '../../providers/rules';
import { writeCuts } from '../../domain/shot-cuts';
import { moveStage } from '../../stages/repo';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';

/** All 05 §5 fields; the nullable ones stay null until a later slice (3.01) fills them. */
export function minimalShotSpec(prompt: string, durationSec: number): ShotSpec {
  return {
    subjectAction: prompt,
    shotSize: null,
    cameraAngle: null,
    cameraMovement: null,
    lens: null,
    lighting: null,
    mood: null,
    environment: null,
    dialogue: [],
    sound: null,
    durationSec,
    references: [],
    continuityNotes: null,
    negative: null,
  };
}

/** Cut 1 of a new shot: the whole duration, the spec's fields (DL-105 (3)). */
export function firstCut(spec: ShotSpec): ShotCut {
  return { ord: 1, startSec: 0, endSec: spec.durationSec, framing: spec.shotSize, angle: spec.cameraAngle, move: spec.cameraMovement, action: spec.subjectAction, dialogue: null, refs: spec.references };
}

/**
 * Why `durationSec` does not fit the manifest, or null: inside `capabilities.durations` and on its `allowed` list or its
 * step (`durations.step`, else the `duration` ParamSpec's `step`; no step on either = no step check), then block rules.
 */
export function durationProblem(manifest: ModelManifest, durationSec: number): string | null {
  const d = manifest.capabilities.durations;
  if (d !== null) {
    const range = `${d.min} to ${d.max} seconds`;
    if (durationSec < d.min || durationSec > d.max) return `${manifest.displayName} takes a duration of ${range} (got ${durationSec})`;
    if (d.allowed !== undefined) {
      if (!d.allowed.includes(durationSec)) return `${manifest.displayName} takes one of ${d.allowed.join(', ')} seconds (got ${durationSec})`;
    } else {
      const step = d.step ?? manifest.params.find((p) => p.key === 'duration')?.step;
      if (step !== undefined && step > 0) {
        const n = (durationSec - d.min) / step;
        if (Math.abs(n - Math.round(n)) > 1e-9) return `${manifest.displayName} takes a duration of ${range} in steps of ${step} (got ${durationSec})`;
      }
    }
  }
  const base = defaultRequest(manifest);
  return evaluateRules(manifest, { ...base, params: { ...base.params, duration: durationSec } }).find((i) => i.severity === 'block')?.message ?? null;
}

/** Checks `durationSec` against the manifest `resolveVideoModel` picks for the shot (DL-93; Q-1-116). */
export function checkDuration(ctx: HandlerCtx, shotModelId: string | null, durationSec: number): void {
  const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
  if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
  const manifest = resolveVideoModelFor(ctx.engine, open.db.sqlite, shotModelId);
  const problem = durationProblem(manifest, durationSec);
  if (problem !== null) throw kineError('preflight_failed', problem, { at: ctx.now });
}

export const command = defineCommand({
  type: 'shot.create',
  payload: ShotCreatePayloadSchema,
  result: ShotCreateResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, prompt, durationSec }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const scene = tx.sqlite.prepare('SELECT shots_node_id AS s FROM scene WHERE id = ?').get(sceneId) as { s: string | null } | undefined;
      if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      if (scene.s === null) throw kineError('invalid_request', 'the scene has no shots node: generate videos first', { at: ctx.now });
      checkDuration(ctx, null, durationSec);

      const existing = tx.sqlite.prepare('SELECT order_key AS k, folder_name AS f FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(sceneId) as { k: string; f: string }[];
      const orderKey = orderKeyBetween(existing.at(-1)?.k ?? null, null);
      // The next number after the highest one ever used in this scene (folder names are fixed, 02).
      const used = existing.map((r) => Number(/^SH(\d+)$/.exec(r.f)?.[1] ?? 0));
      const folder = `SH${String(Math.max(0, ...used) + 1).padStart(2, '0')}`;
      const shotId = ulid(ctx.now);
      const cardId = ulid(ctx.now);
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      const spec = minimalShotSpec(prompt, durationSec);

      tx.sqlite
        .prepare('INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, model_id, settings_json, spec_json, prompt_override, status) VALUES (?,?,?,?,?,NULL,?,?,?,?)')
        .run(shotId, sceneId, orderKey, folder, durationSec, '{}', JSON.stringify(spec), prompt, 'ready_to_generate');
      const shotsNodeId = scene.s;
      writeCuts(tx, shotId, [firstCut(spec)]);
      tx.sqlite.prepare("INSERT INTO card (id, node_id, kind, shot_id) VALUES (?,?,'shot_video',?)").run(cardId, shotsNodeId, shotId);
      open.events.emit(
        [
          {
            type: 'shot.upserted',
            entityId: shotId,
            data: {
              scene_id: sceneId, order_key: orderKey, folder_name: folder, duration_sec: durationSec, model_id: null, settings: {}, spec,
              prompt_override: prompt, chain_prev: false, stale_chain_at: null, status: 'ready_to_generate', approved_at: null,
            },
          },
          { type: 'card.upserted', entityId: cardId, data: { node_id: shotsNodeId, kind: 'shot_video', look_id: null, shot_id: shotId, selected_take_id: null, current_take_id: null, take_count: 0 } },
        ],
        emitCtx,
      );
      if (ctx.projectId !== undefined) {
        moveStage(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, { subjectType: 'shot', subjectId: shotId, stage: 'shot', status: 'draft', eventReason: 'user' });
      }
      return { shotId, nodeId: shotsNodeId, cardId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
