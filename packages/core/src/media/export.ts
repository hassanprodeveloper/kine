import type { FfmpegRunner, MediaProbe } from './ffmpeg';

export type ExportFormat = 'mp4_h264' | 'mp4_h265' | 'mov_prores_422' | 'mov_prores_422_hq';
export const EXPORT_FORMATS: readonly ExportFormat[] = ['mp4_h264', 'mp4_h265', 'mov_prores_422', 'mov_prores_422_hq'];

export interface EncoderStatus {
  format: ExportFormat;
  available: boolean;
  reason?: 'encoder_unavailable';
}

const isMov = (f: ExportFormat) => f.startsWith('mov_');
const BASE_PIXELS = 1920 * 1080;
const BASE_KBPS = 20_000; // spec 10 §7: VBR ~20 Mbps @1080p

/** OS hardware encoder (spec 10 §7/§8); null where none exists. No GPL software fallback (PL-18). */
export function encoderFor(format: ExportFormat, platform: NodeJS.Platform): string | null {
  if (isMov(format)) return 'prores_ks';
  const codec = format === 'mp4_h264' ? 'h264' : 'hevc';
  if (platform === 'darwin') return `${codec}_videotoolbox`;
  if (platform === 'win32') return `${codec}_mf`;
  return null;
}

/** Clip file name (spec 10 §3/§7); orders are the current 1-based order numbers. */
export function exportClipName(o: { sceneOrder: number; shotOrder: number; takeOrder: number }, format: ExportFormat): string {
  const p = (n: number, w: number) => String(n).padStart(w, '0');
  return `S${p(o.sceneOrder, 3)}_SH${p(o.shotOrder, 2)}_T${p(o.takeOrder, 2)}.${isMov(format) ? 'mov' : 'mp4'}`;
}

/** Stream copy only on an exact codec + container (+ audio codec) match. ProRes never: the probe carries no profile. */
export function canPassthrough(format: ExportFormat, probe: MediaProbe): boolean {
  if (isMov(format)) return false;
  const vcodec = format === 'mp4_h264' ? 'h264' : 'hevc';
  // ffprobe names mp4 and mov alike ("mov,mp4,m4a,…")
  if (probe.vcodec !== vcodec || !probe.container.split(',').includes('mp4')) return false;
  return !probe.hasAudio || probe.acodec === 'aac';
}

/** ffmpeg args (without the runner's spawn flags). Throws when the format has no encoder on this platform. */
export function exportArgs(format: ExportFormat, probe: MediaProbe, inAbs: string, outAbs: string, platform: NodeJS.Platform): string[] {
  const head = ['-y', '-i', inAbs];
  if (canPassthrough(format, probe)) return [...head, '-c', 'copy', '-movflags', '+faststart', outAbs];
  const enc = encoderFor(format, platform);
  if (!enc) throw new Error(`no encoder for ${format} on ${platform}`);
  const video = isMov(format)
    ? ['-c:v', enc, '-profile:v', format === 'mov_prores_422' ? '2' : '3']
    : [
        '-c:v', enc,
        '-b:v', `${Math.round((BASE_KBPS * probe.width * probe.height) / BASE_PIXELS)}k`,
        ...(format === 'mp4_h265' ? ['-tag:v', 'hvc1'] : []),
      ];
  const audio = !probe.hasAudio ? ['-an'] : isMov(format) ? ['-c:a', 'pcm_s16le', '-ar', '48000'] : ['-c:a', 'aac', '-b:a', '320k'];
  return [...head, ...video, ...audio, ...(isMov(format) ? [] : ['-movflags', '+faststart']), outAbs];
}

/** One 1-frame lavfi test encode per hardware encoder; ProRes is always available (Q-V16-2). */
export async function checkEncoders(runner: Pick<FfmpegRunner, 'run'>, platform: NodeJS.Platform): Promise<EncoderStatus[]> {
  return Promise.all(
    EXPORT_FORMATS.map(async (format): Promise<EncoderStatus> => {
      if (isMov(format)) return { format, available: true };
      const enc = encoderFor(format, platform);
      if (enc) {
        try {
          await runner.run(['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=25', '-frames:v', '1', '-c:v', enc, '-f', 'null', '-']);
          return { format, available: true };
        } catch {
          /* fall through */
        }
      }
      return { format, available: false, reason: 'encoder_unavailable' };
    }),
  );
}
