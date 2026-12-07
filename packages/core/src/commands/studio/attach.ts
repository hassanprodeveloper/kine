// studio.attach {source:'file', path} (16 §8, H4): copy one reference file into the library's `inputs/`, probe it and
// record a ready imported asset (role `import`). Counts and roles are checked against the model later (studio/roles.ts).
import { StudioAttachPayloadSchema, StudioAttachResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { kineError } from '../../errors';
import { INPUT_EXTENSIONS, InputError, storeInput } from '../../studio/inputs';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

/** The host dialog's file types (A-51): the accepted reference extensions by kind. */
const FILTERS = [
  { name: 'Images', extensions: Object.keys(INPUT_EXTENSIONS).filter((e) => INPUT_EXTENSIONS[e]?.kind === 'image') },
  { name: 'Video', extensions: Object.keys(INPUT_EXTENSIONS).filter((e) => INPUT_EXTENSIONS[e]?.kind === 'video') },
  { name: 'Audio', extensions: Object.keys(INPUT_EXTENSIONS).filter((e) => INPUT_EXTENSIONS[e]?.kind === 'audio') },
];

export const command = defineCommand({
  type: 'studio.attach',
  payload: StudioAttachPayloadSchema,
  result: StudioAttachResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    // A-56: no `path` = the engine asks the host for one (dialog.openFile); a cancelled dialog answers null.
    const path = payload.path ?? (await ctx.engine.get('hostRpc').call('dialog.openFile', { filters: FILTERS })).path;
    if (path === null) return null;
    const open = openUnlockedProject(ctx);
    const assetId = ulid(ctx.now);
    let stored;
    try {
      stored = await storeInput(open.root, assetId, path, ctx.engine.get('downloader').probe());
    } catch (e) {
      if (e instanceof InputError) throw kineError('invalid_request', e.message, { at: ctx.now });
      throw e;
    }
    const { info } = stored;
    open.tx((tx) => {
      tx.sqlite
        .prepare(
          "INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, codec, container, sha256, size_bytes, bytes_done, width, height, duration_ms, fps, created_at) VALUES (?,?, 'import', ?, 'ready', 'imported', ?,?,?,?,?,?,?,?,?,?,?)",
        )
        .run(assetId, stored.kind, stored.relPath, info.mime ?? stored.mime, info.codec ?? null, info.container ?? null, stored.sha256, stored.size, stored.size, info.width ?? null, info.height ?? null, info.durationMs ?? null, info.fps ?? null, ctx.now);
      open.events.emit(
        [{ type: 'asset.updated', entityId: assetId, data: { kind: stored.kind, role: 'import', rel_path: stored.relPath, state: 'ready', origin: 'imported', mime: info.mime ?? stored.mime, size_bytes: stored.size } }],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
    });
    return {
      assetId,
      kind: stored.kind,
      ...(info.width !== undefined ? { width: Math.round(info.width) } : {}),
      ...(info.height !== undefined ? { height: Math.round(info.height) } : {}),
      ...(info.durationMs !== undefined ? { durationMs: Math.round(info.durationMs) } : {}),
    };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
