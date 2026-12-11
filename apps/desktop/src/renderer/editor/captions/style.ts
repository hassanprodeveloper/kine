// Restyle a caption track in one command (E8-T02a, A-E8-6). No upstream counterpart.
import type { EditorProject, EditorTextStyle } from '@kine/schema';
import type { Command } from '../commands/types';
import { layoutCaption, referenceStage, type CaptionPosition } from './build';
import { CAPTION_ID_PREFIX, DEFAULT_ASPECT } from './insert';

export type CaptionStylePatch = Partial<Omit<EditorTextStyle, 'background'>> & { background?: Partial<EditorTextStyle['background']>; position?: CaptionPosition };

const isCaption = (id: string): boolean => id.startsWith(CAPTION_ID_PREFIX);

/** Overlay tracks that hold at least one `caption-*` element, top first. */
export function captionTracks(project: EditorProject): EditorProject['tracks']['overlay'] {
  return project.tracks.overlay.filter((t) => t.elements.some((e) => e.type === 'text' && isCaption(e.id)));
}

/** The position a caption sits at, read back from its transform (a third of the stage either side of centre). */
function positionOf(y: number, stageHeight: number): CaptionPosition {
  if (y < -stageHeight / 6) return 'top';
  if (y > stageHeight / 6) return 'bottom';
  return 'middle';
}

export function styleCaptionsCommand(trackId: string, patch: CaptionStylePatch, opts: { aspect?: number } = {}): Command {
  return {
    label: 'Style captions',
    apply(project) {
      const next = structuredClone(project);
      const track = next.tracks.overlay.find((t) => t.id === trackId);
      if (track === undefined) return null;
      const stage = referenceStage(opts.aspect ?? DEFAULT_ASPECT);
      const { position, background, ...rest } = patch;
      const targets: string[] = [];
      for (const el of track.elements) {
        if (el.type !== 'text' || !isCaption(el.id) || el.style === undefined) continue;
        const style: EditorTextStyle = { ...el.style, ...rest, background: { ...el.style.background, ...background } };
        // The wrap is redone from the words: line breaks made by the previous wrap are not kept.
        const verticalAlign = position ?? positionOf(el.transform?.y ?? 0, stage.height);
        const { content, x, y } = layoutCaption({ text: el.content.replace(/\n/g, ' '), style, stage, placement: { verticalAlign } });
        el.style = style;
        el.content = content;
        el.transform = { x, y, scaleX: el.transform?.scaleX ?? 1, scaleY: el.transform?.scaleY ?? 1, rotate: el.transform?.rotate ?? 0 };
        el.origin = 'user';
        targets.push(el.id);
      }
      if (targets.length === 0) return null;
      return { project: next, targets };
    },
  };
}
