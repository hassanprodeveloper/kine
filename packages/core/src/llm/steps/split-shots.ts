// `scene.splitShots` (08 §7, S2-T13, W20): one approved scene -> ordered shots (duration + prompt text). Tools none, max
// turns 3, effort high. Backend-agnostic: no CLI flags here. The shots and their `shot_video` cards are written with the
// Shots node's `ready` (Q-1-111); nothing is submitted to a provider (C13).
import * as z from 'zod';
import { SplitShotsInputSchema as BaseInputSchema, SplitShotsOutputSchema, type ModelManifest, type SplitShotsInput as BaseInput, type SplitShotsOutput } from '@kine/schema';
import { ulid } from 'ulid';
import { firstCut, minimalShotSpec } from '../../commands/shot/create';
import { writeCuts } from '../../domain/shot-cuts';
import { orderKeysBetween } from '../../domain/order-key';
import { writeShotLooks } from '../../domain/shot-looks';
import type { OpenProject } from '../../project/service';
import { moveStage } from '../../stages/repo';
import { defineStep, TIMEOUT_EXTRACT_MS } from './define';

/** The base input plus the scene's constants block (V6-T11, Q-V6-4): `sceneConstantsBlock(bible)` when the scene has a bible. */
const SplitShotsInputSchema = BaseInputSchema.extend({ constants: z.string().nullable().optional() });
type SplitShotsInput = BaseInput & { constants?: string | null | undefined };

export const SPLIT_SHOTS_STEP_ID = 'scene.splitShots';

const INSTRUCTIONS = `You split one scene of a screenplay into shots for a film production tool.

Read the scene the user sends and return one JSON object that matches the schema:
- shots: the shots in the order they are cut together. "order" counts from 1. "durationSec" is the length of the shot in whole seconds and never exceeds the maximum the user states. "prompt" is one plain sentence or two that describes what the camera sees: the subject, what it does and where. "chainPrev" is true when the shot continues directly from the previous one (same subject and place, the next moment), so its start frame is the previous shot's last frame; false for a new angle or a cut. The first shot is always false.

Stay with what the scene says. Do not add characters, places or events that are not in it.`;

/**
 * The longest shot in seconds (A-15; no model is selected at split time): the maximum duration of the project's default
 * video model, else the app default video model, else the smallest maximum over all `modality: video` manifests, so any
 * later model choice still fits. A default that is unknown or has no duration range falls through to the next source.
 * `null` when no video manifest bounds the duration. Read only from manifests, never typed.
 */
export function shotDurationLimit(
  catalog: { get(id: string): ModelManifest | undefined; models(): ModelManifest[] },
  projectDefault: string | null | undefined,
  appDefault: string | null | undefined,
): number | null {
  for (const id of [projectDefault, appDefault]) {
    if (id === null || id === undefined || id === '') continue;
    const m = catalog.get(id);
    if (m?.modality === 'video' && m.capabilities.durations !== null) return m.capabilities.durations.max;
  }
  const maxes = catalog
    .models()
    .filter((m) => m.modality === 'video')
    .flatMap((m) => (m.capabilities.durations === null ? [] : [m.capabilities.durations.max]));
  return maxes.length === 0 ? null : Math.min(...maxes);
}

/**
 * Writes the shot rows (`prompt_override` stays NULL so card.generate uses the formatter, A-V17-9; `duration_sec`, `spec_json` from `minimalShotSpec`,
 * fixed `SHnn` folders after the highest one used) and one `shot_video` card each on the scene's Shots node, inside the
 * caller's transaction (nested calls join it).
 */
export function persistShots(project: OpenProject, input: SplitShotsInput, out: SplitShotsOutput, now: number): void {
  const shots = [...out.shots].sort((a, b) => a.order - b.order);
  project.tx((tx) => {
    const existing = tx.sqlite.prepare('SELECT order_key AS k, folder_name AS f FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(input.sceneId) as { k: string; f: string }[];
    const keys = orderKeysBetween(existing.at(-1)?.k ?? null, null, shots.length);
    const used = Math.max(0, ...existing.map((r) => Number(/^SH(\d+)$/.exec(r.f)?.[1] ?? 0)));
    shots.forEach((s, i) => {
      const shotId = ulid(now);
      const cardId = ulid(now);
      const folder = `SH${String(used + i + 1).padStart(2, '0')}`;
      const chainPrev = s.chainPrev && (i > 0 || existing.length > 0); // the first shot has nothing to chain to
      const spec = minimalShotSpec(s.prompt, s.durationSec);
      tx.sqlite
        .prepare('INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, model_id, settings_json, spec_json, prompt_override, status, chain_prev) VALUES (?,?,?,?,?,NULL,?,?,NULL,?,?)')
        .run(shotId, input.sceneId, keys[i], folder, s.durationSec, '{}', JSON.stringify(spec), 'ready_to_generate', chainPrev ? 1 : 0);
      writeCuts(tx, shotId, [firstCut(spec)]);
      tx.sqlite.prepare("INSERT INTO card (id, node_id, kind, shot_id) VALUES (?,?,'shot_video',?)").run(cardId, input.nodeId, shotId);
      moveStage(tx.orm, { projectId: project.id, now, emit: (e) => project.events.emit(e) }, { subjectType: 'shot', subjectId: shotId, stage: 'shot', status: 'draft', eventReason: 'engine' });
      writeShotLooks(tx.sqlite, input.sceneId, shotId); // W2: the scene's looks used (S4-T07)
      project.events.emit([
        {
          type: 'shot.upserted',
          entityId: shotId,
          data: {
            scene_id: input.sceneId, order_key: keys[i]!, folder_name: folder, duration_sec: s.durationSec, model_id: null, settings: {}, spec,
            prompt_override: null, chain_prev: chainPrev, stale_chain_at: null, status: 'ready_to_generate', approved_at: null,
          },
        },
        { type: 'card.upserted', entityId: cardId, data: { node_id: input.nodeId, kind: 'shot_video', look_id: null, shot_id: shotId, selected_take_id: null, current_take_id: null, take_count: 0 } },
      ]);
    });
  });
}

export const step = defineStep<SplitShotsInput, SplitShotsOutput>({
  id: SPLIT_SHOTS_STEP_ID,
  scope: 'film',
  input: SplitShotsInputSchema,
  output: SplitShotsOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      input.slugline === null ? null : `Slugline: ${input.slugline}`,
      input.summary === null ? null : `Summary: ${input.summary}`,
      input.maxDurationSec === null ? null : `Maximum shot duration: ${input.maxDurationSec} seconds.`,
      input.text === null ? null : `Scene text:\n${input.text}`,
      input.constants == null ? null : `${input.constants}\nEvery shot prompt follows these constants.`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n\n'),
  }),
  effort: 'high',
  maxTurns: 3,
  timeoutMs: TIMEOUT_EXTRACT_MS,
  // A shot longer than the model limit is an issue like a schema one: one retry, then the node fails (A-15).
  postValidate: (output, input) =>
    input.maxDurationSec === null
      ? []
      : output.shots.filter((s) => s.durationSec > input.maxDurationSec!).map((s) => `shot ${s.order} lasts ${s.durationSec} seconds; the maximum is ${input.maxDurationSec} seconds`),
  // Q-1-111: the shot rows and cards commit with the node's `ready`.
  onSuccess: (_tx, output, env) => persistShots(env.project, env.input, output, env.now),
});
