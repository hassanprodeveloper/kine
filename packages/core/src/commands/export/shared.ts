// Shared by export.takes and export.timeline: node-first, the `export_job` row and `export.updated` come before any ffmpeg call.
import { ulid } from 'ulid';
import type { ExportScope } from '@kine/schema';
import { kineError } from '../../errors';
import type { HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';

export function createExportJob(ctx: HandlerCtx, kind: 'clips' | 'edl' | 'fcpxml' | 'editor', params: { scope: ExportScope; format: string } | { format: string; path: 'fast' | 'render'; sidecars: false }, destination?: string): { exportId: string } {
  const open = openUnlockedProject(ctx);
  const media = ctx.engine.get('media');
  const exporter = ctx.engine.get('mediaExport');
  if (!media.status().available) throw kineError('invalid_request', 'Export needs ffmpeg, which was not found', { at: ctx.now });
  const exportId = ulid(ctx.now);
  // DL-101 (2): the payload's folder, else the remembered one; none -> the job fails at delivery.
  const outDir = destination ?? (ctx.engine.get('settings').get('lastExportDir') as string | null | undefined) ?? null;
  const tmp = `tmp/export-${exportId}`;
  open.tx((tx) => {
    tx.sqlite
      .prepare('INSERT INTO export_job (id, kind, params_json, state, progress, out_dir, tmp_rel_path, created_at, updated_at) VALUES (?,?,?,?,0,?,?,?,?)')
      .run(exportId, kind, JSON.stringify(params), 'queued', outDir, tmp, ctx.now, ctx.now);
    open.events.emit(
      [{ type: 'export.updated', entityId: exportId, data: { exportId, state: 'queued', progress: 0, out_rel_path: null, error: null } }],
      { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
    );
  });
  exporter.startExport(open.id, exportId);
  return { exportId };
}
