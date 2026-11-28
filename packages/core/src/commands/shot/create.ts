// shot.create (03 §3, 04 §2): one transaction writes the shot, its `shot` node and its `shot_video` card (cards before
// jobs). Thin path (Q-1-19): the manual prompt is `shot.prompt_override`; `spec_json` holds a minimal valid ShotSpec.
import { ShotCreatePayloadSchema, ShotCreateResultSchema, type ModelManifest } from '@kine/schema';
import { ulid } from 'ulid';
import { SHOT_NODE_STEP_X } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { orderKeyBetween } from '../../domain/order-key';
import { kineError } from '../../errors';
import { defaultRequest, evaluateRules } from '../../providers/rules';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';

/** All 05 §5 fields; the nullable ones stay null until a later slice (3.01) fills them. */
export function minimalShotSpec(prompt: string, durationSec: number): Record<string, unknown> {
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

/** Checks `durationSec` against the manifest of `shot.model_id ?? settings.defaults.videoModel ?? first video manifest` (Q-1-116). */
export function checkDuration(ctx: HandlerCtx, shotModelId: string | null, durationSec: number): void {
  const { engine } = ctx;
  const catalog = engine.get('catalog');
  const modelId = shotModelId ?? engine.get('settings').get('defaults').videoModel ?? undefined;
  const manifest =
    modelId !== undefined && modelId !== '' ? catalog.get(modelId) : catalog.models().find((m) => m.modality === 'video');
  if (manifest === undefined) throw kineError('model_unavailable', `unknown model ${modelId ?? '(none)'}`, { at: ctx.now });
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
      if (scene.s === null) throw kineError('invalid_request', 'the scene has no shots node: create videos first', { at: ctx.now });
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
      // One column after the right-most shot node (a count would collide once a node is ever removed).
      const last = (tx.sqlite.prepare("SELECT MAX(x) AS m FROM node WHERE type = 'shot' AND canvas = ?").get(`scene:${sceneId}`) as { m: number | null }).m;
      const index = last === null ? 0 : Math.round(last / SHOT_NODE_STEP_X) + 1;
      const node = ensureNode(
        tx,
        { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) },
        { type: 'shot', canvas: `scene:${sceneId}`, refId: shotId, idemKey: `shot:${shotId}`, x: SHOT_NODE_STEP_X * index, y: 0, state: 'ready' },
      );
      tx.sqlite.prepare("INSERT INTO card (id, node_id, kind, shot_id) VALUES (?,?,'shot_video',?)").run(cardId, node.nodeId, shotId);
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
          { type: 'card.upserted', entityId: cardId, data: { node_id: node.nodeId, kind: 'shot_video', look_id: null, shot_id: shotId, selected_take_id: null, current_take_id: null, take_count: 0 } },
        ],
        emitCtx,
      );
      return { shotId, nodeId: node.nodeId, cardId };
    });
  },
});
