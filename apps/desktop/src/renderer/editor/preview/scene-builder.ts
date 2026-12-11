// The render tree of a project (E1-T04). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/scene-builder.ts, reduced to the visible video and image clips of the main and overlay tracks (E3-T04).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import { projectDuration } from '../store/selectors';
import { ImageNode } from './nodes/image-node';
import { RootNode } from './nodes/root-node';
import { VideoNode } from './nodes/video-node';

/** Bottom to top (main, then overlay tracks from the last up to index 0), so `resolveActive` picks the topmost; hidden tracks and elements are skipped (A-E3-13). */
export function buildScene(project: EditorProject): RootNode {
  const root = new RootNode({ duration: projectDuration(project) });
  for (const track of [project.tracks.main, ...[...project.tracks.overlay].reverse()]) {
    if (track.hidden) continue;
    for (const e of track.elements) {
      if (e.hidden) continue;
      const timing = { startTime: e.startTime, duration: e.duration, trimStart: e.trimStart };
      if (e.type === 'video') root.add(new VideoNode({ ...timing, assetId: e.assetId }));
      else if (e.type === 'image') root.add(new ImageNode({ ...timing, assetId: e.assetId }));
    }
  }
  return root;
}
