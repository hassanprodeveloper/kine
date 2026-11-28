// card.generate (03 §3): node-first / cards-before-jobs (04 §2). One transaction inserts the take(s) and their
// first attempt (`waiting`), updates the card and stages take.upserted / attempt.updated / card.upserted; the tracker
// reacts to the committed `attempt.updated` (Q-1-40). The job row is written later, in the submit transaction (07 §8).
import { CardGeneratePayloadSchema, CardGenerateResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { kineError } from '../../errors';
import { takeRelPath, type TakeKind } from '../../domain/take';
import { defineCommand } from '../define';

interface CardRow { id: string; shot_id: string | null; kind: string; take_count: number }
interface ShotRow {
  id: string;
  folder_name: string;
  duration_sec: number;
  model_id: string | null;
  settings_json: string;
  prompt_override: string | null;
  scene_folder: string;
}

export const command = defineCommand({
  type: 'card.generate',
  payload: CardGeneratePayloadSchema,
  result: CardGenerateResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
    const { engine } = ctx;
    const project = ctx.projectId === undefined ? undefined : engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw bad('project is not open');

    const n = payload.variants ?? 1;
    return project.tx((tx) => {
      const card = tx.sqlite.prepare('SELECT id, shot_id, kind, take_count FROM card WHERE id = ? AND deleted_at IS NULL').get(payload.cardId) as CardRow | undefined;
      if (card === undefined) throw bad(`unknown card ${payload.cardId}`);
      if (card.kind !== 'shot_video' || card.shot_id === null) throw bad(`card ${card.id} is not a video card`);
      const shot = tx.sqlite
        .prepare('SELECT s.id, s.folder_name, s.duration_sec, s.model_id, s.settings_json, s.prompt_override, sc.folder_name AS scene_folder FROM shot s JOIN scene sc ON sc.id = s.scene_id WHERE s.id = ?')
        .get(card.shot_id) as ShotRow | undefined;
      if (shot === undefined) throw bad(`card ${card.id} has no shot`);
      // Q-1-19: the thin path's manual prompt is `shot.prompt_override`.
      if (shot.prompt_override === null || shot.prompt_override.trim() === '') throw bad('shot has no prompt');

      const modelId = shot.model_id ?? engine.get('settings').get('defaults').videoModel;
      if (modelId === null || modelId === '') throw bad('no video model chosen for this shot');
      const manifest = engine.get('catalog').get(modelId);
      if (manifest === undefined) throw kineError('model_unavailable', `unknown model ${modelId}`, { at: ctx.now });
      if (n > manifest.capabilities.variants.max) throw bad(`${manifest.displayName} allows at most ${manifest.capabilities.variants.max} variant(s) per request`);

      // Manifest defaults, then the shot's own settings; duration comes from the shot; `draft` follows the take kind (06 §3.1).
      const settings: Record<string, unknown> = {};
      for (const p of manifest.params) if (p.default !== undefined) settings[p.key] = p.default;
      Object.assign(settings, JSON.parse(shot.settings_json) as Record<string, unknown>);
      if (manifest.params.some((p) => p.key === 'duration')) settings.duration = shot.duration_sec;
      const kind: TakeKind = manifest.capabilities.draft.kind === 'native' && settings.draft === true ? 'draft' : 'standard';
      if (manifest.params.some((p) => p.key === 'draft')) settings.draft = kind === 'draft';
      const resolution = String(settings.resolution);

      const max = tx.sqlite.prepare('SELECT COALESCE(MAX(number), 0) AS m FROM take WHERE card_id = ?').get(card.id) as { m: number };
      const now = ctx.now;
      const takeIds: string[] = [];
      const insertTake = tx.sqlite.prepare(
        'INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      );
      const insertAttempt = tx.sqlite.prepare(
        "INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?,?,1,'user','waiting',?)",
      );
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      for (let i = 0; i < n; i++) {
        const number = max.m + 1 + i;
        const takeId = ulid(now);
        const attemptId = ulid(now);
        const relPath = takeRelPath({ sceneFolder: shot.scene_folder, shotFolder: shot.folder_name, number, kind, resolution, modelId: manifest.id });
        const request = { prompt: shot.prompt_override, modelId: manifest.id, provider: manifest.provider, durationSec: shot.duration_sec, settings, relPath };
        insertTake.run(takeId, card.id, number, i, kind, manifest.id, manifest.provider, JSON.stringify(request), 'waiting', now);
        insertAttempt.run(attemptId, takeId, now);
        takeIds.push(takeId);
        project.events.emit(
          [
            { type: 'take.upserted', entityId: takeId, data: { card_id: card.id, number, variant_index: i, kind, parent_take_id: null, model_id: manifest.id, provider: manifest.provider, status: 'waiting', output_asset_id: null, created_at: now, finished_at: null } },
            { type: 'attempt.updated', entityId: attemptId, data: { take_id: takeId, number: 1, trigger: 'user', state: 'waiting', pause_reason: null, error: null, auto_retry_count: 0, next_retry_at: null, created_at: now, submitted_at: null, finished_at: null } },
          ],
          emitCtx,
        );
      }
      const current = takeIds[takeIds.length - 1]!;
      const takeCount = card.take_count + n;
      tx.sqlite.prepare('UPDATE card SET current_take_id = ?, take_count = ? WHERE id = ?').run(current, takeCount, card.id);
      project.events.emit([{ type: 'card.upserted', entityId: card.id, data: { current_take_id: current, take_count: takeCount } }], emitCtx);
      return { takeIds };
    });
  },
});
