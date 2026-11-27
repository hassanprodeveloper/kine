// S3.4: make a >= 2 GiB H.264 MP4 (+faststart) into $KINE_SPIKE_OUT/protocol/ (Q-S-r16).
// Step 1: 30 s high-bitrate 1080p clip with h264_videotoolbox.
// Step 2: stream-copy loop of that clip until the size target is passed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const out = process.env.KINE_SPIKE_OUT;
if (!out) throw new Error('KINE_SPIKE_OUT is not set');
const ffmpeg = process.env.KINE_SPIKE_FFMPEG ?? path.join(out, 'ffmpeg/darwin-x64/bin/ffmpeg');
const ffprobe = process.env.KINE_SPIKE_FFPROBE ?? path.join(out, 'ffmpeg/darwin-x64/bin/ffprobe');
const dir = path.join(out, 'protocol');
fs.mkdirSync(dir, { recursive: true });
const clip = path.join(dir, 'clip.mp4');
const target = path.join(dir, 'big.mp4');
const MIN_BYTES = 2 * 1024 ** 3;
const CLIP_SECONDS = 30;
// NOTE: h264_videotoolbox ignored this target in practice (measured average ~16 Mbps, not 100M);
// the >= 2 GiB size is reached by looping the clip below, not by bitrate.
const CLIP_BITRATE = '100M';

function run(bin: string, args: string[]) {
  const r = spawnSync(bin, args, { stdio: ['ignore', 'inherit', 'inherit'], shell: false });
  if (r.status !== 0) throw new Error(`${path.basename(bin)} exited ${r.status}`);
}

if (!fs.existsSync(clip)) {
  run(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=24:duration=${CLIP_SECONDS}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${CLIP_SECONDS}`,
    '-c:v', 'h264_videotoolbox', '-b:v', CLIP_BITRATE, '-g', '48', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', clip]);
}
const clipSize = fs.statSync(clip).size;
const loops = Math.ceil(MIN_BYTES / clipSize) + 1;
const tmp = path.join(dir, 'big.tmp.mp4');
run(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
  '-stream_loop', String(loops - 1), '-i', clip,
  '-c', 'copy', '-movflags', '+faststart', tmp]);
fs.renameSync(tmp, target);

const probe = spawnSync(ffprobe, ['-v', 'error', '-show_entries',
  'format=duration,size,bit_rate:stream=codec_name,profile,width,height,r_frame_rate',
  '-of', 'json', target], { encoding: 'utf8', shell: false });
const size = fs.statSync(target).size;
console.log(JSON.stringify({ target, size, sizeGiB: +(size / 1024 ** 3).toFixed(3), minOk: size >= MIN_BYTES, loops, probe: JSON.parse(probe.stdout) }, null, 2));
if (size < MIN_BYTES) process.exit(1);
