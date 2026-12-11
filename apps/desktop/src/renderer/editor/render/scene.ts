// The render tree of a whole project. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/scene-builder.ts (buildScene, buildTrackNodes, getVisibleSortedElements), every visual element type (A-E6-3).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle, identityTransform, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';
import { projectDuration } from '../store/selectors';
import { BackgroundNode } from './nodes/background-node';
import { EffectLayerNode } from './nodes/effect-layer-node';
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

/** Background nodes go in first, so they draw at the bottom (A-E7-6): a colour node for the whole project, or a blur node per visible main video/image element. */
function addBackground(root: RootNode, project: EditorProject, duration: number): void {
  const bg = project.background;
  if (bg === undefined) return;
  const identity = { trimStart: 0, transform: identityTransform(), opacity: 1 };
  if (bg.type === 'color') {
    root.add(new BackgroundNode({ ...identity, startTime: 0, duration, elementId: 'background', trackId: project.tracks.main.id, kind: 'color', color: bg.color }));
    return;
  }
  if (project.tracks.main.hidden) return;
  for (const e of visibleSorted(project.tracks.main)) {
    if (e.type !== 'video' && e.type !== 'image') continue;
    root.add(
      new BackgroundNode({ ...identity, trimStart: e.trimStart, startTime: e.startTime, duration: e.duration, elementId: e.id, trackId: project.tracks.main.id, kind: 'blur', intensity: bg.intensity, assetId: e.assetId, source: e.type }),
    );
  }
}

/** Bottom to top: main, then overlay tracks from the last index up to index 0. Hidden tracks and elements are skipped; audio and placeholders draw nothing. */
export function buildRenderScene(project: EditorProject): RootNode {
  const duration = projectDuration(project);
  const root = new RootNode({ duration });
  addBackground(root, project, duration);
  for (const track of [project.tracks.main, ...[...project.tracks.overlay].reverse()]) {
    if (track.hidden) continue;
    for (const e of visibleSorted(track)) {
      if (e.type === 'audio' || e.type === 'placeholder') continue;
      if (e.type === 'effect') {
        root.add(
          new EffectLayerNode({ startTime: e.startTime, duration: e.duration, trimStart: 0, transform: identityTransform(), opacity: 1, elementId: e.id, trackId: track.id, effectType: e.effectType, params: e.params }),
        );
        continue;
      }
      const base = {
        startTime: e.startTime,
        duration: e.duration,
        trimStart: e.trimStart,
        ...(e.type === 'video' && e.retime !== undefined ? { rate: e.retime.rate } : {}),
        transform: e.transform ?? identityTransform(),
        opacity: e.opacity ?? 1,
        ...(e.animations !== undefined ? { animations: e.animations } : {}),
        elementId: e.id,
        trackId: track.id,
      };
      const withFx = { ...base, effects: e.effects ?? [] };
      const withMasks = e.type === 'video' || e.type === 'image' || e.type === 'graphic' ? { ...withFx, masks: e.masks ?? [] } : withFx;
      if (e.type === 'video') root.add(new VideoNode({ ...withMasks, assetId: e.assetId }));
      else if (e.type === 'image') root.add(new ImageNode({ ...withMasks, assetId: e.assetId }));
      else if (e.type === 'text') root.add(new TextNode({ ...withFx, content: e.content, style: e.style ?? defaultTextStyle() }));
      else if (e.type === 'sticker') root.add(new StickerNode({ ...withFx, stickerId: e.stickerId }));
      else root.add(new GraphicNode({ ...withMasks, definitionId: e.definitionId, params: e.params }));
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
