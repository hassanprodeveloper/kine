// The render tree of a whole project. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/scene-builder.ts (buildScene, buildTrackNodes, getVisibleSortedElements), every visual element type (A-E6-3).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle, identityTransform, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';
import { projectDuration } from '../store/selectors';
import { GraphicNode } from './nodes/graphic-node';
import { ImageNode } from './nodes/image-node';
import { RootNode } from './nodes/root-node';
import { StickerNode } from './nodes/sticker-node';
import { TextNode } from './nodes/text-node';
import { VideoNode } from './nodes/video-node';

/** Visible elements of a track, by start then id. */
function visibleSorted(track: EditorTrack): EditorElement[] {
  return track.elements
    .filter((e) => e.hidden !== true)
    .sort((a, b) => a.startTime - b.startTime || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Bottom to top: main, then overlay tracks from the last index up to index 0. Hidden tracks and elements are skipped; audio and placeholders draw nothing. */
export function buildRenderScene(project: EditorProject): RootNode {
  const root = new RootNode({ duration: projectDuration(project) });
  for (const track of [project.tracks.main, ...[...project.tracks.overlay].reverse()]) {
    if (track.hidden) continue;
    for (const e of visibleSorted(track)) {
      if (e.type === 'audio' || e.type === 'placeholder' || e.type === 'effect') continue; // an effect layer draws nothing yet (E7-T02b)
      const base = {
        startTime: e.startTime,
        duration: e.duration,
        trimStart: e.trimStart,
        transform: e.transform ?? identityTransform(),
        opacity: e.opacity ?? 1,
        elementId: e.id,
        trackId: track.id,
      };
      if (e.type === 'video') root.add(new VideoNode({ ...base, assetId: e.assetId }));
      else if (e.type === 'image') root.add(new ImageNode({ ...base, assetId: e.assetId }));
      else if (e.type === 'text') root.add(new TextNode({ ...base, content: e.content, style: e.style ?? defaultTextStyle() }));
      else if (e.type === 'sticker') root.add(new StickerNode({ ...base, stickerId: e.stickerId }));
      else root.add(new GraphicNode({ ...base, definitionId: e.definitionId, params: e.params }));
    }
  }
  return root;
}

/** The asset of the topmost drawn video or image element (text, sticker and graphic are skipped), or empty. */
export function topDrawnAsset(project: EditorProject, drawn: string[]): string {
  const byId = new Map<string, EditorElement>();
  for (const t of [project.tracks.main, ...project.tracks.overlay]) for (const e of t.elements) byId.set(e.id, e);
  for (let i = drawn.length - 1; i >= 0; i--) {
    const e = byId.get(drawn[i]!);
    if (e !== undefined && (e.type === 'video' || e.type === 'image')) return e.assetId;
  }
  return '';
}
