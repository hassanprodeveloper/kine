// sheet.upload (Task 2.07; PRD "Upload", 10 §6, Q-2-51, Q-2-52, Q-2-65): the engine asks the host for an image file,
// re-checks the extension and the content, copies the bytes into `sheets/...` (`.part` -> fsync -> rename, no symlink
// followed on the way in) and adds a ready imported take: no attempt, no job. The picked path never leaves this function.
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, constants, fsyncSync, mkdirSync, openSync, readSync, renameSync, rmSync, fstatSync, writeSync } from 'node:fs';
import { extname, isAbsolute } from 'node:path';
import { SheetUploadPayloadSchema, SheetUploadResultSchema, type SubjectKind } from '@kine/schema';
import { ulid } from 'ulid';
import { lockedSheetMessage } from '../../domain/lock';
import { lookUse } from '../../domain/subjects';
import { KineErrorException, kineError } from '../../errors';
import type { ProbeInfo } from '../../storage/download';
import { resolveInside } from '../../storage/paths';
import { ensureSheetFolder, nextSheetVersion, sheetFolderRel, sheetRelPath } from '../../storage/sheet-path';
import { defineCommand } from '../define';
import type { ProjectTx } from '../../project/hooks';
import { openUnlockedProject } from '../script/paste';

/** 10 §6: `.png`, `.jpg`, `.webp`; `jpeg` is the same format as `jpg` and is stored as `jpg` (Q-2-14). */
export const UPLOAD_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const;
const FILTERS = [{ name: 'Images', extensions: [...UPLOAD_EXTENSIONS] }];
/** Kine safety bound on one imported sheet (not a provider fact); same size class as the sync image bound (Q-2-73). */
export const MAX_SHEET_UPLOAD_BYTES = 64 * 1024 * 1024;
const CHUNK = 1 << 20;

type Format = 'png' | 'jpg' | 'webp';
const MIME: Record<Format, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** The format the first bytes announce, or undefined. A cheap decode check; the real probe (ffprobe) runs after it. */
function sniff(head: Buffer): Format | undefined {
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg';
  if (head.length >= 12 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return undefined;
}

function fsyncDir(dir: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch {
    // Windows cannot open a directory for fsync; the rename itself is already durable there.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

interface LookRow {
  look_slug: string;
  subject_slug: string;
  kind: SubjectKind;
  locked: string | null;
}

export const command = defineCommand({
  type: 'sheet.upload',
  payload: SheetUploadPayloadSchema,
  result: SheetUploadResultSchema,
  stream: 'project',
  async handle(ctx, { lookId }) {
    const open = openUnlockedProject(ctx);
    const bad = (message: string) => kineError('invalid_request', message, { at: ctx.now });
    const lockedError = (message: string) => kineError('locked', message, { at: ctx.now });
    const readLook = (tx: ProjectTx): LookRow => {
      const row = tx.sqlite
        .prepare(
          'SELECT l.slug AS look_slug, s.slug AS subject_slug, s.kind AS kind, l.locked_sheet_asset_id AS locked FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL',
        )
        .get(lookId) as LookRow | undefined;
      if (row === undefined) throw bad(`unknown look ${lookId}`);
      if (row.locked !== null) throw lockedError(lockedSheetMessage(lookUse(tx, lookId))); // Q-2-19
      return row;
    };
    open.tx((tx) => void readLook(tx));

    // Test builds only (14 §7): the native dialog cannot be driven, so the env var stands in for the pick (Q-2-52).
    const testPath = ctx.engine.boot.testMode ? process.env['KINE_TEST_SHEET_UPLOAD_PATH'] : undefined;
    const picked = testPath ? testPath : (await ctx.engine.get('hostRpc').call('dialog.openFile', { filters: FILTERS })).path;
    if (picked === null) return { cancelled: true as const };

    // Whatever the dialog answered is re-checked here: absolute path, allowed extension, regular file, known header.
    if (!isAbsolute(picked)) throw bad('The picked file is not usable');
    const claimed = extname(picked).slice(1).toLowerCase();
    if (!(UPLOAD_EXTENSIONS as readonly string[]).includes(claimed)) throw bad('Only PNG, JPG and WebP images can be imported');
    const ext: Format = claimed === 'jpeg' ? 'jpg' : (claimed as Format);

    const tmp = resolveInside(open.root, `tmp/sheet-upload.${randomBytes(6).toString('hex')}.part`);
    let finalAbs: string | undefined;
    try {
      mkdirSync(resolveInside(open.root, 'tmp'), { recursive: true });
      const hash = createHash('sha256');
      let size = 0;
      let format: Format | undefined;
      let src: number;
      try {
        src = openSync(picked, constants.O_RDONLY);
      } catch {
        throw bad('The picked file could not be read');
      }
      try {
        if (!fstatSync(src).isFile()) throw bad('The picked file is not a regular file');
        // `O_EXCL | O_NOFOLLOW`: the destination is new and never a link (12 §7).
        const dst = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o644);
        try {
          const buf = Buffer.alloc(CHUNK);
          for (;;) {
            const n = readSync(src, buf, 0, CHUNK, null);
            if (n === 0) break;
            if (size === 0) {
              format = sniff(buf.subarray(0, n));
              if (format === undefined || format !== ext) throw bad('The file is not a valid image of that type');
            }
            size += n;
            if (size > MAX_SHEET_UPLOAD_BYTES) throw bad('The image is too large to import');
            hash.update(buf.subarray(0, n));
            for (let off = 0; off < n; ) off += writeSync(dst, buf, off, n - off); // short writes continue
          }
          if (size === 0) throw bad('The picked file is empty');
          fsyncSync(dst);
        } finally {
          closeSync(dst);
        }
      } catch (e) {
        if (e instanceof KineErrorException) throw e;
        throw bad('The picked file could not be read');
      } finally {
        closeSync(src);
      }

      // The same ffprobe check downloads get (07 §9); without bundled ffmpeg only the header check applies.
      let info: ProbeInfo = {};
      const probe = ctx.engine.get('downloader').probe();
      if (probe !== undefined) {
        try {
          info = (await probe(tmp)) ?? {};
        } catch {
          throw bad('The image could not be decoded');
        }
      }

      const sha256 = hash.digest('hex');
      const assetId = ulid(ctx.now);
      const takeId = ulid(ctx.now);
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      let renamed = false;
      try {
        const out = open.tx((tx) => {
          const look = readLook(tx); // re-read: the look may have been locked while the dialog was open
          const card = tx.sqlite.prepare("SELECT id, take_count FROM card WHERE look_id = ? AND kind = 'sheet' AND deleted_at IS NULL").get(lookId) as
            | { id: string; take_count: number }
            | undefined;
          if (card === undefined) throw bad(`look ${lookId} has no sheet card`);
          const relPath = sheetRelPath({ kind: look.kind, subjectSlug: look.subject_slug, lookSlug: look.look_slug, version: nextSheetVersion(tx, lookId), ext });
          ensureSheetFolder(open.root, sheetFolderRel({ kind: look.kind, subjectSlug: look.subject_slug, lookSlug: look.look_slug }));
          finalAbs = resolveInside(open.root, relPath);
          renameSync(tmp, finalAbs);
          renamed = true;
          fsyncDir(resolveInside(open.root, sheetFolderRel({ kind: look.kind, subjectSlug: look.subject_slug, lookSlug: look.look_slug })));
          const number = (tx.sqlite.prepare('SELECT COALESCE(MAX(number), 0) AS m FROM take WHERE card_id = ?').get(card.id) as { m: number }).m + 1;
          const mime = MIME[ext];
          tx.sqlite
            .prepare(
              "INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, sha256, size_bytes, bytes_done, width, height, created_at) VALUES (?, 'image', 'sheet', ?, 'ready', 'imported', ?, ?, ?, ?, ?, ?, ?)",
            )
            .run(assetId, relPath, mime, sha256, size, size, info.width ?? null, info.height ?? null, ctx.now);
          tx.sqlite
            .prepare(
              "INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at, finished_at) VALUES (?,?,?,0,'standard',NULL,NULL,?, 'ready', ?, ?, ?)",
            )
            .run(takeId, card.id, number, JSON.stringify({ imported: true }), assetId, ctx.now, ctx.now);
          const takeCount = card.take_count + 1;
          tx.sqlite.prepare('UPDATE card SET current_take_id = ?, take_count = ? WHERE id = ?').run(takeId, takeCount, card.id);
          open.events.emit(
            [
              {
                type: 'asset.updated',
                entityId: assetId,
                data: { kind: 'image', role: 'sheet', rel_path: relPath, state: 'ready', origin: 'imported', mime, size_bytes: size, ...(info.width !== undefined ? { width: info.width } : {}), ...(info.height !== undefined ? { height: info.height } : {}) },
              },
              {
                type: 'take.upserted',
                entityId: takeId,
                data: { card_id: card.id, number, variant_index: 0, kind: 'standard', parent_take_id: null, model_id: null, provider: null, status: 'ready', output_asset_id: assetId, created_at: ctx.now, finished_at: ctx.now },
              },
              { type: 'card.upserted', entityId: card.id, data: { current_take_id: takeId, take_count: takeCount } },
            ],
            emitCtx,
          );
          return { cardId: card.id, takeId };
        });
        // dims/mime from ffprobe when the bundled ffmpeg exists and the downloader probe was not enough.
        ctx.engine.get('media').enqueueProbe(open.id, assetId);
        return out;
      } catch (e) {
        if (renamed && finalAbs !== undefined) rmSync(finalAbs, { force: true }); // the transaction rolled back
        throw e;
      }
    } finally {
      rmSync(tmp, { force: true });
    }
  },
});
