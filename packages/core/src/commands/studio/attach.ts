// studio.attach {source:'file', path} (16 §8, H4): copy one reference file into the library's `inputs/`, probe it and
// record a ready imported asset (role `import`). Counts and roles are checked against the model later (studio/roles.ts).
import { StudioAttachPayloadSchema, StudioAttachResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { kineError } from '../../errors';
import { InputError, storeInput } from '../../studio/inputs';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'studio.attach',
  payload: StudioAttachPayloadSchema,
  result: StudioAttachResultSchema,
  stream: 'project',
  async handle(ctx, { path }) {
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
