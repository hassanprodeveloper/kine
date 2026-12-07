// export.formats (Q-V16-2): clip formats the computer can encode (`checkEncoders`); EDL and FCPXML are plain text, always available.
import { ExportFormatsPayloadSchema, ExportFormatsResultSchema } from '@kine/schema';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'export.formats',
  payload: ExportFormatsPayloadSchema,
  result: ExportFormatsResultSchema,
  stream: 'app',
  async handle(ctx) {
    const media = ctx.engine.get('media');
    const exporter = ctx.engine.get('mediaExport');
    const clips = media.status().available
      ? await exporter.checkEncoders()
      : (['mp4_h264', 'mp4_h265', 'mov_prores_422', 'mov_prores_422_hq'] as const).map((format) => ({ format, available: false, reason: 'ffmpeg_missing' }));
    return {
      formats: [
        ...clips.map((c) => ({ format: c.format, available: c.available, ...(c.reason !== undefined ? { reason: c.reason } : {}) })),
        { format: 'edl' as const, available: true },
        { format: 'fcpxml' as const, available: true },
      ],
    };
  },
});
