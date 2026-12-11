// The render tree of a whole project. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/scene-builder.ts (buildScene, buildTrackNodes, getVisibleSortedElements), reduced to video and image nodes (A-E6-3); text, sticker and graphic come in E6-T01c.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { identityTransform, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';
import { projectDuration } from '../store/selectors';
import { ImageNode } from './nodes/image-node';
import { RootNode } from './nodes/root-node';
import { VideoNode } from './nodes/video-node';

/** Visible elements of a track, by start then id. */
function visibleSorted(track: EditorTrack): EditorElement[] {
  return track.elements
    .filter((e) => e.hidden !== true)
    .sort((a, b) => a.startTime - b.startTime || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Bottom to top: main, then overlay tracks from the last index up to index 0. Hidden tracks and elements are skipped; types not drawn yet draw nothing. */
export function buildRenderScene(project: EditorProject): RootNode {
  const root = new RootNode({ duration: projectDuration(project) });
  for (const track of [project.tracks.main, ...[...project.tracks.overlay].reverse()]) {
    if (track.hidden) continue;
    for (const e of visibleSorted(track)) {
      if (e.type !== 'video' && e.type !== 'image') continue;
      const params = {
        startTime: e.startTime,
        duration: e.duration,
        trimStart: e.trimStart,
        transform: e.transform ?? identityTransform(),
        opacity: e.opacity ?? 1,
        elementId: e.id,
        trackId: track.id,
        assetId: e.assetId,
      };
      root.add(e.type === 'video' ? new VideoNode(params) : new ImageNode(params));
    }
  }
  return root;
}
