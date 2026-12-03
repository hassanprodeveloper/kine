// sheet.probeUpload (S4-T02, A-31): header check and pixel size of a picked sheet image for the Upload panel. Without a
// `path` the engine asks the host for one (dialog.openFile, PNG/JPG); a cancelled dialog answers `path: null`.
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { extname, isAbsolute } from 'node:path';
import { SheetProbeUploadPayloadSchema, SheetProbeUploadResultSchema } from '@kine/schema';
import { headerSize, sniff, UPLOAD_EXTENSIONS, UPLOAD_FILTERS } from '../commands/sheet/upload';
import { defineQuery } from './define';

const HEAD_BYTES = 1 << 20;
const none = (path: string | null) => ({ path, width: null, height: null, ok: false });

export const query = defineQuery({
  type: 'sheet.probeUpload',
  payload: SheetProbeUploadPayloadSchema,
  result: SheetProbeUploadResultSchema,
  stream: 'project',
  async handle(ctx, { path }) {
    const picked = path ?? (await ctx.engine.get('hostRpc').call('dialog.openFile', { filters: UPLOAD_FILTERS })).path;
    if (picked === null) return none(null);
    if (!isAbsolute(picked) || !(UPLOAD_EXTENSIONS as readonly string[]).includes(extname(picked).slice(1).toLowerCase())) return none(picked);
    let fd: number | undefined;
    try {
      fd = openSync(picked, constants.O_RDONLY);
      if (!fstatSync(fd).isFile()) return none(picked);
      const buf = Buffer.alloc(HEAD_BYTES);
      const n = readSync(fd, buf, 0, HEAD_BYTES, null);
      const head = buf.subarray(0, n);
      const format = sniff(head);
      const claimed = extname(picked).slice(1).toLowerCase() === 'png' ? 'png' : 'jpg';
      if (format === undefined || format !== claimed) return none(picked);
      const size = headerSize(head, format);
      return { path: picked, width: size?.width ?? null, height: size?.height ?? null, ok: true };
    } catch {
      return none(picked);
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  },
});
