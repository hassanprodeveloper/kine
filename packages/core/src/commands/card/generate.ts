// card.generate (03 §3): node-first / cards-before-jobs (04 §2). One transaction inserts the take(s) and their
// first attempt (`waiting`), updates the card and stages take.upserted / attempt.updated / card.upserted; the tracker
// reacts to the committed `attempt.updated` (Q-1-40). The job row is written later, in the submit transaction (07 §8).
import { CardGeneratePayloadSchema, CardGenerateResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { shotFormatContext, shotRequestRefs } from '../../prompt/context';
import { formatShotPrompt } from '../../prompt/format';
import { EMPTY_CUT_ACTION } from '../../domain/shot-cuts';
import { waitingOn, type ChainShot } from '../../domain/chain';
import { wantsDraftFor } from '../../domain/draft';
import { createTakes } from '../../domain/generate-takes';
import { takeRelPath, type TakeKind } from '../../domain/take';
import { resolveVideoModelFor } from '../../domain/video-model';
import { resolveSheetModel } from '../../domain/sheet-prompt';
import { assertFrameSupport } from './create-keyframe';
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
const KEYFRAME_WHICH = { keyframe_start: 'start', keyframe_end: 'end' } as const;

export const command = defineCommand({
  type: 'card.generate',
  payload: CardGeneratePayloadSchema,
  result: CardGenerateResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const { engine } = ctx;
    const project = ctx.projectId === undefined ? undefined : engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return project.tx((tx) => generateCard(tx, project, ctx, payload));
  },
});

/** One card's takes inside the caller's transaction; `card.generate` and `shots.generateDrafts` both use it. */
export function generateCard(
  tx: ProjectTx,
  project: OpenProject,
  ctx: HandlerCtx,
  payload: { cardId: string; variants?: number; force?: boolean | undefined; draft?: boolean | undefined },
): { takeIds: string[]; deduped?: true } {
  const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
  const { engine } = ctx;
  const n = payload.variants ?? 1;
  const card = tx.sqlite.prepare('SELECT id, shot_id, kind, take_count FROM card WHERE id = ? AND deleted_at IS NULL').get(payload.cardId) as CardRow | undefined;
  if (card === undefined) throw bad(`unknown card ${payload.cardId}`);
  const which = KEYFRAME_WHICH[card.kind as keyof typeof KEYFRAME_WHICH] as 'start' | 'end' | undefined;
  if ((card.kind !== 'shot_video' && which === undefined) || card.shot_id === null) throw bad(`card ${card.id} is not a video or keyframe card`);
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
  // V7-T12 (Q-V7-2): a non-empty override is sent verbatim (DL-105 (3)); otherwise the formatter's text, the same text shot.promptPreview shows.
  const sendManifest = resolveVideoModelFor(engine, tx.sqlite, shot.model_id);
  let sentPrompt: string;
  let sentNegative: string | undefined;
  if (shot.prompt_override !== null && shot.prompt_override.trim() !== '') {
    sentPrompt = shot.prompt_override;
  } else {
    const built = shotFormatContext(tx.sqlite, shot.id, sendManifest);
    if (built === null || built.cuts.every((c) => c.action === EMPTY_CUT_ACTION)) throw bad('shot has no prompt');
    // A formatter `preflight_failed` (too long) propagates: Generate is refused and nothing is created. Lint never refuses.
    const out = formatShotPrompt(built.spec, built.cuts, { ...built.ctx, promptOverride: null });
    sentPrompt = out.prompt;
    sentNegative = out.negative;
  }

  const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
  if (which !== undefined) {
    // V14-T01: a keyframe is an image take made with the shot's image model; it is approved like any take (take.approve).
    assertFrameSupport(ctx, tx.sqlite, shot.model_id, which);
    if (n > 1) throw bad('A keyframe is generated one take at a time');
    const image = resolveSheetModel(ctx, tx.sqlite, undefined);
    const imageSettings: Record<string, unknown> = {};
    for (const p of image.params) if (p.default !== undefined) imageSettings[p.key] = p.default;
    const version = String(card.take_count + 1).padStart(2, '0');
    const relPath = `scenes/${shot.scene_folder}/${shot.folder_name}/keyframes/${which}_v${version}.png`;
    return createTakes(tx, project, emitCtx, {
      card,
      n,
      kind: 'standard',
      modelId: image.id,
      provider: image.provider,
      now: ctx.now,
      force: payload.force,
      intent: { subject: card.id, prompt: sentPrompt, inputs: { n, settings: imageSettings, which } },
      requestFor: () => ({ prompt: sentPrompt, modelId: image.id, provider: image.provider, settings: imageSettings, relPath, assetRole: 'keyframe' }),
    });
  }

  const manifest = sendManifest;
  if (n > manifest.capabilities.variants.max) throw bad(`${manifest.displayName} allows at most ${manifest.capabilities.variants.max} variant(s) per request`);

  // Manifest defaults, then the shot's own settings; duration comes from the shot; `draft` follows the take kind (06 §3.1).
  const settings: Record<string, unknown> = {};
  for (const p of manifest.params) if (p.default !== undefined) settings[p.key] = p.default;
  Object.assign(settings, JSON.parse(shot.settings_json) as Record<string, unknown>);
  if (manifest.params.some((p) => p.key === 'duration')) settings.duration = shot.duration_sec;
  // W21/W22: Generate makes a draft take (the manifest's draft resolution) where the manifest declares native drafts and draft first is on; else standard (DL-56).
  // V4-T08: only when the call (override) or the project default wants a draft; else a standard take at the manifest defaults.
  const draft = manifest.capabilities.draft.kind === 'native' && wantsDraftFor(tx.sqlite, payload.draft);
  if (draft && manifest.capabilities.draft.draftResolution !== undefined) settings.resolution = manifest.capabilities.draft.draftResolution;
  const kind: TakeKind = draft ? 'draft' : 'standard';
  if (manifest.params.some((p) => p.key === 'draft')) settings.draft = kind === 'draft';
  // The formatter's negative goes where the manifest says: a `field` negative lands on the model's negative param.
  if (sentNegative !== undefined) {
    Object.assign(settings, negativeSetting(manifest, sentNegative));
  }
  const resolution = String(settings.resolution);

  // An approved start/end keyframe goes out as the first/last frame (05 §7); a chained shot's first frame is the previous shot's last (04 §8). One reader shared with shot.promptPreview.
  const frameRefs = shotRequestRefs(tx.sqlite, shot.id, manifest);
  if (frameRefs.chainMissing !== null) throw kineError('dependency_blocked', `The last frame of ${frameRefs.chainMissing.folderName} is not ready yet.`, { at: ctx.now });
  const references = frameRefs.requests;
  // Regenerating answers the stale-chain warning (6.04).
  if (tx.sqlite.prepare('UPDATE shot SET stale_chain_at = NULL WHERE id = ? AND stale_chain_at IS NOT NULL').run(shot.id).changes > 0) {
    project.events.emit([{ type: 'shot.upserted', entityId: shot.id, data: { stale_chain_at: null } }], emitCtx);
  }
  return createTakes(tx, project, emitCtx, {
    card,
    n,
    kind,
    modelId: manifest.id,
    provider: manifest.provider,
    now: ctx.now,
    force: payload.force,
    intent: { subject: card.id, prompt: sentPrompt, inputs: { n, settings, durationSec: shot.duration_sec, references } },
    requestFor: (number) => {
      const relPath = takeRelPath({ sceneFolder: shot.scene_folder, shotFolder: shot.folder_name, number, kind, resolution, modelId: manifest.id });
      return { prompt: sentPrompt, modelId: manifest.id, provider: manifest.provider, durationSec: shot.duration_sec, settings, relPath, ...(references.length > 0 ? { references } : {}) };
    },
  });
}

/** A `field` negative goes to the manifest's `negative_prompt` param; an `inline` one is already in the text, `none` drops it (A-V7-T12-1). */
export function negativeSetting(manifest: { capabilities: { negativePrompt: string }; params: readonly { key: string }[] }, negative: string): Record<string, string> {
  return manifest.capabilities.negativePrompt === 'field' && manifest.params.some((p) => p.key === NEGATIVE_KEY) ? { [NEGATIVE_KEY]: negative } : {};
}
const NEGATIVE_KEY = 'negative_prompt';

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'quote' } as const;
