import { frameOf, snapToFrame, type EditorElement, type EditorFps, type EditorProject, type EditorTrack } from '@kine/schema';

// Export plan (E4-T01, A-E4-1, DL-134 (7)): pure cut list and cut-only classifier, no I/O.
export type EditorExportReason = 'overlay' | 'audio_track' | 'image' | 'text' | 'transform' | 'retime' | 'volume' | 'effect' | 'mask' | 'animation' | 'background' | 'muted' | 'gap';
export interface EditorExportSegment {
  elementId: string;
  assetId: string;
  startTicks: number;
  inTicks: number;
  durationTicks: number;
}
export interface EditorExportPlan {
  path: 'fast' | 'render';
  reasons: EditorExportReason[];
  durationTicks: number;
  durationFrames: number;
  segments: EditorExportSegment[];
}

const ORDER: EditorExportReason[] = ['overlay', 'audio_track', 'image', 'text', 'transform', 'retime', 'volume', 'effect', 'mask', 'animation', 'background', 'muted', 'gap'];

const drawable = (t: EditorTrack): EditorElement[] => (t.hidden ? [] : t.elements.filter((e) => !e.hidden && e.type !== 'placeholder'));

export function planEditorExport(project: EditorProject, fps: EditorFps): EditorExportPlan {
  const { main, overlay, audio } = project.tracks;
  const mainEls = drawable(main);
  const overlayEls = overlay.flatMap(drawable);
  const audioEls = audio.flatMap(drawable);
  const all = [...mainEls, ...overlayEls, ...audioEls];
  if (all.length === 0) return { path: 'fast', reasons: [], durationTicks: 0, durationFrames: 0, segments: [] };

  const durationTicks = snapToFrame(Math.max(...all.map((e) => e.startTime + e.duration)), fps);
  const reasons = new Set<EditorExportReason>();
  if (overlayEls.length > 0) reasons.add('overlay');
  if (audioEls.length > 0) reasons.add('audio_track');
  if (all.some((e) => e.type === 'image')) reasons.add('image');
  if (all.some((e) => e.type === 'text')) reasons.add('text');
  const identity = (t: { x: number; y: number; scaleX: number; scaleY: number; rotate: number }) => t.x === 0 && t.y === 0 && t.scaleX === 1 && t.scaleY === 1 && t.rotate === 0;
  if (mainEls.some((e) => (e.type === 'video' || e.type === 'image') && ((e.transform !== undefined && !identity(e.transform)) || (e.opacity !== undefined && e.opacity < 1)))) reasons.add('transform');
  if (all.some((e) => (e.type === 'video' || e.type === 'audio') && e.retime !== undefined && e.retime.rate !== 1)) reasons.add('retime');
  if (mainEls.some((e) => e.type === 'video' && e.volume !== undefined && e.volume !== 0)) reasons.add('volume');
  // E7 (A-E7-4): effects, masks, animations and a non-default background need the render path.
  if (all.some((e) => e.type === 'effect' || ('effects' in e && e.effects?.some((f) => f.enabled)))) reasons.add('effect');
  if (mainEls.some((e) => 'masks' in e && e.masks !== undefined && e.masks.length > 0)) reasons.add('mask');
  if (mainEls.some((e) => 'animations' in e && e.animations !== undefined && Object.keys(e.animations).length > 0)) reasons.add('animation');
  const bg = project.background;
  if (bg !== undefined && !(bg.type === 'color' && bg.color.toLowerCase() === '#000000')) reasons.add('background');
  if (mainEls.some((e) => e.type === 'video' && e.sourceAudio === false)) reasons.add('muted');
  if (main.muted && mainEls.length > 0) reasons.add('muted');
  if (mainEls.some((e) => e.type === 'video' && e.muted)) reasons.add('muted');

  // Gap: any time in [0, duration) not covered by a drawable video or image on a visible track.
  const cover = [...mainEls, ...overlayEls]
    .filter((e) => e.type === 'video' || e.type === 'image')
    .map((e) => [e.startTime, e.startTime + e.duration] as const)
    .sort((a, b) => a[0] - b[0]);
  let reach = 0;
  for (const [s, e] of cover) {
    if (s > reach) break;
    reach = Math.max(reach, e);
  }
  if (reach < durationTicks) reasons.add('gap');

  const segments: EditorExportSegment[] = mainEls
    .flatMap((e) => (e.type === 'video' ? [e] : []))
    .sort((a, b) => a.startTime - b.startTime)
    .map((e) => ({ elementId: e.id, assetId: e.assetId, startTicks: e.startTime, inTicks: e.trimStart, durationTicks: e.duration }));

  const sorted = ORDER.filter((r) => reasons.has(r));
  return { path: sorted.length === 0 ? 'fast' : 'render', reasons: sorted, durationTicks, durationFrames: frameOf(durationTicks, fps), segments };
}
