// Studio reference inputs (16 §3 H4): a picked image, video or audio file is copied into `<library>/inputs/` and probed.
// Kind comes from the extension, then the probe must agree it is decodable; the picked path never leaves this module.
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeSync } from 'node:fs';
import { extname, isAbsolute } from 'node:path';
import type { ProbeInfo, Probe } from '../storage/download';
import { resolveInside } from '../storage/paths';
import type { ReferenceKind } from './roles';

export const INPUTS_DIR = 'inputs';
/** Kine safety bound on one reference file (not a provider fact; per-model byte limits are the adapter's validate()). */
export const MAX_INPUT_BYTES = 2 * 1024 * 1024 * 1024;
export const INPUT_EXTENSIONS: Record<string, { kind: ReferenceKind; mime: string }> = {
  png: { kind: 'image', mime: 'image/png' },
  jpg: { kind: 'image', mime: 'image/jpeg' },
  jpeg: { kind: 'image', mime: 'image/jpeg' },
  webp: { kind: 'image', mime: 'image/webp' },
  mp4: { kind: 'video', mime: 'video/mp4' },
  mov: { kind: 'video', mime: 'video/quicktime' },
  webm: { kind: 'video', mime: 'video/webm' },
  mp3: { kind: 'audio', mime: 'audio/mpeg' },
  wav: { kind: 'audio', mime: 'audio/wav' },
  m4a: { kind: 'audio', mime: 'audio/mp4' },
  aac: { kind: 'audio', mime: 'audio/aac' },
};
export const INPUT_FORMAT_MESSAGE = 'Add a PNG, JPG, WebP, MP4, MOV, WebM, MP3, WAV, M4A or AAC file.';
const CHUNK = 1 << 20;

export class InputError extends Error {}

export interface StoredInput {
  kind: ReferenceKind;
  mime: string;
  ext: string;
  relPath: string;
  sha256: string;
  size: number;
  info: ProbeInfo;
}

/** Kind and extension for a picked path, or undefined when the type is not accepted. */
export function classifyInput(picked: string): { kind: ReferenceKind; mime: string; ext: string } | undefined {
  const ext = extname(picked).slice(1).toLowerCase();
  const hit = INPUT_EXTENSIONS[ext];
  return hit === undefined ? undefined : { ...hit, ext: ext === 'jpeg' ? 'jpg' : ext };
}

/** Copies `picked` to `inputs/<assetId>.<ext>` (`.part` -> fsync -> rename), then probes it. */
export async function storeInput(root: string, assetId: string, picked: string, probe: Probe | undefined): Promise<StoredInput> {
  if (!isAbsolute(picked)) throw new InputError('The picked file is not usable');
  const cls = classifyInput(picked);
  if (cls === undefined) throw new InputError(INPUT_FORMAT_MESSAGE);
  const relPath = `${INPUTS_DIR}/${assetId}.${cls.ext}`;
  mkdirSync(resolveInside(root, INPUTS_DIR), { recursive: true });
  const finalAbs = resolveInside(root, relPath);
  const tmp = resolveInside(root, `${INPUTS_DIR}/${assetId}.${randomBytes(4).toString('hex')}.part`);
  const hash = createHash('sha256');
  let size = 0;
  try {
    let src: number;
    try {
      src = openSync(picked, constants.O_RDONLY);
    } catch {
      throw new InputError('The picked file could not be read');
    }
    try {
      if (!fstatSync(src).isFile()) throw new InputError('The picked file is not a regular file');
      const dst = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o644);
      try {
        const buf = Buffer.alloc(CHUNK);
        for (;;) {
          const n = readSync(src, buf, 0, CHUNK, null);
          if (n === 0) break;
          size += n;
          if (size > MAX_INPUT_BYTES) throw new InputError('The file is too large to attach');
          hash.update(buf.subarray(0, n));
          for (let off = 0; off < n; ) off += writeSync(dst, buf, off, n - off);
        }
        if (size === 0) throw new InputError('The picked file is empty');
        fsyncSync(dst);
      } finally {
        closeSync(dst);
      }
    } finally {
      closeSync(src);
    }
    let info: ProbeInfo = {};
    if (probe !== undefined) {
      try {
        info = (await probe(tmp)) ?? {};
      } catch {
        throw new InputError('The file could not be decoded');
      }
    }
    renameSync(tmp, finalAbs);
    return { kind: cls.kind, mime: cls.mime, ext: cls.ext, relPath, sha256: hash.digest('hex'), size, info };
  } finally {
    rmSync(tmp, { force: true });
  }
}
