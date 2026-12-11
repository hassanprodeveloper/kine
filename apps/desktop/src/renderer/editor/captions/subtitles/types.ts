// Subtitle cue types (E8-T02a). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/subtitles/types.ts; imports re-pointed to RE/render/text, text style fields follow A-E6-1.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { TextBackground } from '../../render/text/layout';
import type { TextAlign } from '../../render/text/layout';
import type { TextDecoration, TextFontStyle, TextFontWeight } from '../../render/text/primitives';
import type { CaptionChunk } from '../chunk';

export interface SubtitlePlacementStyle {
  verticalAlign?: 'top' | 'middle' | 'bottom';
  marginLeftRatio?: number;
  marginRightRatio?: number;
  marginVerticalRatio?: number;
}

export interface SubtitleStyleOverrides {
  /** Font size in text units (same space as the element style `fontSize`). */
  fontSize?: number;
  /** Font size as a fraction of the reference stage height; set by the ASS parser, wins over `fontSize`. */
  fontSizeRatioOfPlayHeight?: number;
  fontFamily?: string;
  /** `#rrggbb`. */
  color?: string;
  background?: Pick<TextBackground, 'enabled' | 'color'> & Partial<Omit<TextBackground, 'enabled' | 'color'>>;
  textAlign?: TextAlign;
  fontWeight?: TextFontWeight;
  fontStyle?: TextFontStyle;
  textDecoration?: TextDecoration;
  letterSpacing?: number;
  lineHeight?: number;
  placement?: SubtitlePlacementStyle;
}

export interface SubtitleCue extends CaptionChunk {
  style?: SubtitleStyleOverrides;
}

export interface ParseSubtitleResult {
  captions: SubtitleCue[];
  skippedCueCount: number;
  warnings: string[];
}
