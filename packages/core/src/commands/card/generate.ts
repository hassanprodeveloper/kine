// card.generate (03 §3): node-first / cards-before-jobs (04 §2). One transaction inserts the take(s) and their
// first attempt (`waiting`), updates the card and stages take.upserted / attempt.updated / card.upserted; the tracker
// reacts to the committed `attempt.updated` (Q-1-40). The job row is written later, in the submit transaction (07 §8).
import { CardGeneratePayloadSchema, CardGenerateResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { waitingOn, type ChainShot } from '../../domain/chain';
import { createTakes } from '../../domain/generate-takes';
import { takeRelPath, type TakeKind } from '../../domain/take';
import type { ProjectTx } from '../../project/hooks';
import type { OpenProject } from '../../project/service';
import { defineCommand, type HandlerCtx } from '../define';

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
    const { engine } = ctx;
    const project = ctx.projectId === undefined ? undefined : engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    return project.tx((tx) => generateCard(tx, project, ctx, payload));
  },
});

/** One card's takes inside the caller's transaction; `card.generate` and `shots.generateDrafts` both use it. */
export function generateCard(
  tx: ProjectTx,
  project: OpenProject,
  ctx: HandlerCtx,
  payload: { cardId: string; variants?: number },
  opts: { draft?: boolean } = {},
): { takeIds: string[] } {
  const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
  const { engine } = ctx;
  const n = payload.variants ?? 1;
  {
    const card = tx.sqlite.prepare('SELECT id, shot_id, kind, take_count FROM card WHERE id = ? AND deleted_at IS NULL').get(payload.cardId) as CardRow | undefined;
    if (card === undefined) throw bad(`unknown card ${payload.cardId}`);
    if (card.kind !== 'shot_video' || card.shot_id === null) throw bad(`card ${card.id} is not a video card`);
    const shot = tx.sqlite
      .prepare('SELECT s.id, s.folder_name, s.duration_sec, s.model_id, s.settings_json, s.prompt_override, sc.folder_name AS scene_folder FROM shot s JOIN scene sc ON sc.id = s.scene_id WHERE s.id = ?')
      .get(card.shot_id) as ShotRow | undefined;
    if (shot === undefined) throw bad(`card ${card.id} has no shot`);
    // W23, C11: a chained shot waits until the previous shot is approved; Generate is refused, nothing is created.
    const all = tx.sqlite.prepare('SELECT id, scene_id, order_key, folder_name, chain_prev, status FROM shot').all() as (Omit<ChainShot, 'chain_prev'> & { chain_prev: number })[];
    const chain = all.map((r) => ({ ...r, chain_prev: r.chain_prev === 1 }));
    const self = chain.find((r) => r.id === shot.id);
    const prev = self === undefined ? null : waitingOn(self, chain);
    if (prev !== null) throw kineError('dependency_blocked', `${shot.folder_name} waits until ${prev} is approved.`, { at: ctx.now });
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
    // W21/W22: the drafts path forces a draft where the manifest declares native drafts (DL-56: else standard, at the chosen resolution).
    const native = manifest.capabilities.draft.kind === 'native';
    const draft = native && (opts.draft === true || settings.draft === true);
    if (draft && opts.draft === true && manifest.capabilities.draft.draftResolution !== undefined) settings.resolution = manifest.capabilities.draft.draftResolution;
    const kind: TakeKind = draft ? 'draft' : 'standard';
    if (manifest.params.some((p) => p.key === 'draft')) settings.draft = kind === 'draft';
    const resolution = String(settings.resolution);

    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return createTakes(tx, project, emitCtx, {
      card,
      n,
      kind,
      modelId: manifest.id,
      provider: manifest.provider,
      now: ctx.now,
      requestFor: (number) => {
        const relPath = takeRelPath({ sceneFolder: shot.scene_folder, shotFolder: shot.folder_name, number, kind, resolution, modelId: manifest.id });
        return { prompt: shot.prompt_override, modelId: manifest.id, provider: manifest.provider, durationSec: shot.duration_sec, settings, relPath };
      },
    });
  }
}
