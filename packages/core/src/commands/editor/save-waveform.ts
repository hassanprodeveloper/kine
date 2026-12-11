// editor.saveWaveform (E5-T03a, 03 §3 `editor`, A-E5-5): stores one waveform summary per source asset as a derived `waveform` asset.
import { createHash } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { ulid } from 'ulid';
import { EditorSaveWaveformCommandPayloadSchema, EditorSaveWaveformCommandResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { resolveInside } from '../../storage/paths';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

/** `.part` -> fsync -> rename, the media import pattern (10 §4). */
function writeAtomic(abs: string, bytes: Buffer): void {
  mkdirSync(dirname(abs), { recursive: true });
  const part = `${abs}.part`;
  const fd = openSync(part, 'w');
  try {
    for (let off = 0; off < bytes.length; ) off += writeSync(fd, bytes, off, bytes.length - off);
    fsyncSync(fd);
  } catch (e) {
    closeSync(fd);
    rmSync(part, { force: true });
    throw e;
  }
  closeSync(fd);
  try {
    renameSync(part, abs);
  } catch (e) {
    rmSync(part, { force: true });
    throw e;
  }
}

export const command = defineCommand({
  type: 'editor.saveWaveform',
  payload: EditorSaveWaveformCommandPayloadSchema,
  result: EditorSaveWaveformCommandResultSchema,
  stream: 'project',
  handle(ctx, { assetId, summary }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const src = tx.sqlite.prepare('SELECT kind, state FROM asset WHERE id = ?').get(assetId) as { kind: string; state: string } | undefined;
      if (src === undefined || src.state !== 'ready' || (src.kind !== 'audio' && src.kind !== 'video')) {
        throw kineError('invalid_request', `asset_not_ready: ${assetId}`, { at: ctx.now });
      }
      const existing = tx.sqlite.prepare("SELECT 1 FROM asset WHERE parent_asset_id = ? AND role = 'waveform' AND state = 'ready' LIMIT 1").get(assetId);
      if (existing !== undefined) return { saved: false };
      const relPath = `proxies/waveforms/${assetId}.json`;
      const bytes = Buffer.from(JSON.stringify(summary), 'utf8');
      const abs = resolveInside(open.root, relPath);
      writeAtomic(abs, bytes);
      try {
        tx.sqlite
          .prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,mime,size_bytes,sha256,created_at) VALUES (?,'text','waveform',?,'ready','derived',?,'application/json',?,?,?)")
          .run(ulid(ctx.now), relPath, assetId, statSync(abs).size, createHash('sha256').update(bytes).digest('hex'), ctx.now);
      } catch (e) {
        rmSync(abs, { force: true });
        throw e;
      }
      return { saved: true };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
