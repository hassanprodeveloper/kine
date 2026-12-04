// look.setVoiceRef (V14-T04, PLAN 5.01; 10 §3, Q-V14-3): a character look's voice reference. The input is a picked file path or
// recorded/picked bytes (base64); ffmpeg converts it to WAV, 2-15 s only. The file lands in `sheets/characters/<subject>/<look>/
// voice_ref_vNN.wav` (NN = next free version, an old ref stays on disk) and the look points at its new `voice_ref` asset.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, isAbsolute } from 'node:path';
import { LookSetVoiceRefPayloadSchema, LookSetVoiceRefResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { loadLook } from '../../domain/sheet-prompt';
import { kineError } from '../../errors';
import { FfmpegRunner, ffmpegBinaries } from '../../media/ffmpeg';
import { VOICE_INPUT_EXTENSIONS, convertVoiceRef } from '../../media/voice-ref';
import { resolveInside } from '../../storage/paths';
import { sheetFolderRel } from '../../storage/sheet-path';
import { invalidateForLook } from '../../stages/invalidate';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

const FORMAT_MESSAGE = 'Use a WAV, MP3 or M4A file.';
const MAX_INPUT_BYTES = 30 * 1024 * 1024; // Kine safety bound on the input file, not a provider fact

export const command = defineCommand({
  type: 'look.setVoiceRef',
  payload: LookSetVoiceRefPayloadSchema,
  result: LookSetVoiceRefResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    const bad = (message: string) => kineError('invalid_request', message, { at: ctx.now });
    const look = open.tx((tx) => loadLook(tx.sqlite, payload.lookId, ctx.now));
    if (look.kind !== 'character') throw bad('Only a character look has a voice reference');
    const { ffmpeg, ffprobe } = ffmpegBinaries(ctx.engine.paths.resources, process.platform, process.arch);
    if (!existsSync(ffmpeg)) throw bad('Audio conversion is not available in this build');
    const runner = new FfmpegRunner({ process: ctx.engine.host.process, ffmpegPath: ffmpeg, ffprobePath: ffprobe });

    const stamp = randomBytes(6).toString('hex');
    mkdirSync(resolveInside(open.root, 'tmp'), { recursive: true });
    const inTmp = resolveInside(open.root, `tmp/voice-in.${stamp}.part`);
    const outTmp = resolveInside(open.root, `tmp/voice-ref.${stamp}.tmp.wav`);
    let finalAbs: string | undefined;
    try {
      let input: string;
      if ('path' in payload) {
        if (!isAbsolute(payload.path) || !(VOICE_INPUT_EXTENSIONS as readonly string[]).includes(extname(payload.path).slice(1).toLowerCase())) throw bad(FORMAT_MESSAGE);
        let size: number;
        try {
          const st = statSync(payload.path);
          if (!st.isFile()) throw new Error('not a file');
          size = st.size;
        } catch {
          throw bad('The picked file could not be read');
        }
        if (size > MAX_INPUT_BYTES) throw bad('The audio file is too large to import');
        input = payload.path;
      } else {
        const bytes = Buffer.from(payload.recordingBase64, 'base64');
        if (bytes.length === 0 || bytes.length > MAX_INPUT_BYTES) throw bad('The recording is empty or too large');
        writeFileSync(inTmp, bytes, { flag: 'wx' });
        input = inTmp;
      }
      const { durationSec } = await convertVoiceRef(runner, { inputAbs: input, tmpAbs: outTmp });
      const wav = readFileSync(outTmp);
      const sha256 = createHash('sha256').update(wav).digest('hex');
      const assetId = ulid(ctx.now);
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      const out = open.tx((tx) => {
        const folder = sheetFolderRel({ kind: look.kind, subjectSlug: look.subject_slug, lookSlug: look.look_slug });
        const prefix = `${folder}/`;
        let max = 0;
        for (const { rel_path } of tx.sqlite.prepare("SELECT rel_path FROM asset WHERE role = 'voice_ref' AND substr(rel_path, 1, ?) = ?").all(prefix.length, prefix) as { rel_path: string }[]) {
          const m = /^voice_ref_v(\d+)\.wav$/.exec(rel_path.slice(prefix.length));
          if (m !== null) max = Math.max(max, Number(m[1]));
        }
        const relPath = `${prefix}voice_ref_v${String(max + 1).padStart(2, '0')}.wav`;
        mkdirSync(resolveInside(open.root, folder), { recursive: true });
        finalAbs = resolveInside(open.root, relPath);
        renameSync(outTmp, finalAbs);
        const durationMs = Math.round(durationSec * 1000);
        tx.sqlite
          .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, sha256, size_bytes, bytes_done, duration_ms, created_at) VALUES (?, 'audio', 'voice_ref', ?, 'ready', 'imported', 'audio/wav', ?, ?, ?, ?, ?)")
          .run(assetId, relPath, sha256, wav.length, wav.length, durationMs, ctx.now);
        tx.sqlite.prepare('UPDATE look SET voice_ref_asset_id = ? WHERE id = ?').run(assetId, payload.lookId);
        open.events.emit(
          [
            { type: 'asset.updated', entityId: assetId, data: { kind: 'audio', role: 'voice_ref', rel_path: relPath, state: 'ready', origin: 'imported', mime: 'audio/wav', size_bytes: wav.length, duration_ms: durationMs } },
            { type: 'look.upserted', entityId: payload.lookId, data: { voice_ref_asset_id: assetId } },
          ],
          emitCtx,
        );
        if (ctx.projectId !== undefined) invalidateForLook(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, payload.lookId);
        return { lookId: payload.lookId, assetId, durationSec };
      });
      return out;
    } catch (e) {
      if (finalAbs !== undefined) rmSync(finalAbs, { force: true }); // the transaction rolled back
      throw e;
    } finally {
      rmSync(inTmp, { force: true });
      rmSync(outTmp, { force: true });
    }
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
