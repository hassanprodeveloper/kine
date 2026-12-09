// The render tree of a project (E1-T04). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/scene-builder.ts, reduced to the visible main-track video and image clips.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject } from '@kine/schema';
import { projectDuration } from '../store/selectors';
import { ImageNode } from './nodes/image-node';
import { RootNode } from './nodes/root-node';
import { VideoNode } from './nodes/video-node';

export function buildScene(project: EditorProject): RootNode {
  const root = new RootNode({ duration: projectDuration(project) });
  for (const e of project.tracks.main.elements) {
    if (e.hidden) continue;
    const timing = { startTime: e.startTime, duration: e.duration, trimStart: e.trimStart };
    if (e.type === 'video') root.add(new VideoNode({ ...timing, assetId: e.assetId }));
    else if (e.type === 'image') root.add(new ImageNode({ ...timing, assetId: e.assetId }));
  }
  return root;
}
