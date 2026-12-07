export type TimelineFps = 24 | 25 | 30;
export type TimelineEvent = { clipFile: string; reel: string; durationFrames: number; sceneLabel: string };
export type Timeline = { title: string; fps: TimelineFps; events: TimelineEvent[] };

export const MAX_EDL_EVENTS = 999;

/** NDF timecode; the record start is 01:00:00:00 at the timeline's own fps. */
export function timecode(frames: number, fps: TimelineFps): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const s = Math.floor(frames / fps);
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(frames % fps)}`;
}

/** One EDL string per 999 events; each file restarts event numbers, record time keeps running. */
export function writeEdl(t: Timeline): string[] {
  const files: string[] = [];
  const start = 3600 * t.fps;
  let rec = start;
  let prevScene: string | undefined;
  for (let i = 0; i < Math.max(t.events.length, 1); i += MAX_EDL_EVENTS) {
    const part = t.events.slice(i, i + MAX_EDL_EVENTS);
    const n = files.length + 1;
    const lines = [`TITLE: ${t.title}${t.events.length > MAX_EDL_EVENTS ? ` (${n})` : ''}`, 'FCM: NON-DROP FRAME', ''];
    part.forEach((e, k) => {
      if (e.reel.length !== 8) throw new Error(`EDL reel must be 8 characters: ${e.reel}`);
      const recOut = rec + e.durationFrames;
      lines.push(
        `${String(k + 1).padStart(3, '0')}  ${e.reel} V     C        ${timecode(0, t.fps)} ${timecode(e.durationFrames, t.fps)} ${timecode(rec, t.fps)} ${timecode(recOut, t.fps)}`,
        `* FROM CLIP NAME: ${e.clipFile}`,
      );
      if (e.sceneLabel !== prevScene) lines.push(`* LOC: ${timecode(rec, t.fps)} YELLOW ${e.sceneLabel}`);
      prevScene = e.sceneLabel;
      rec = recOut;
    });
    files.push(lines.join('\n') + '\n');
  }
  return files;
}
