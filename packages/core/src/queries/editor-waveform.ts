// editor.waveform (E5-T03a, A-E5-5): the stored waveform summary of an asset, or null so the renderer recomputes. Read-only.
import { readFileSync } from 'node:fs';
import { EditorWaveformPayloadSchema, EditorWaveformResultSchema, EditorWaveformSchema } from '@kine/schema';
import { kineError } from '../errors';
import { resolveInside } from '../storage/paths';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'editor.waveform',
  payload: EditorWaveformPayloadSchema,
  result: EditorWaveformResultSchema,
  stream: 'project',
  handle(ctx, { assetId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const row = open.db.sqlite
      .prepare("SELECT rel_path FROM asset WHERE parent_asset_id = ? AND role = 'waveform' AND state = 'ready' ORDER BY created_at DESC, id DESC LIMIT 1")
      .get(assetId) as { rel_path: string } | undefined;
    if (row === undefined) return { summary: null };
    try {
      const parsed = EditorWaveformSchema.safeParse(JSON.parse(readFileSync(resolveInside(open.root, row.rel_path), 'utf8')));
      return { summary: parsed.success ? parsed.data : null };
    } catch {
      return { summary: null }; // missing, unreadable or not JSON: the renderer recomputes
    }
  },
});
